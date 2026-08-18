<?php

namespace App\Http\Controllers\Api\Public;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use App\Models\ContactMessage;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\EventSpace;
use App\Models\Restaurant;
use App\Services\AvailabilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PublicBookingController extends Controller
{
    public function store(Request $request, AvailabilityService $availability): JsonResponse
    {
        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'event_space_id' => ['nullable', 'integer', 'exists:event_spaces,id'],
            'date' => ['required', 'date', 'after_or_equal:today'],
            'start_time' => ['required', 'regex:/^\d{2}:\d{2}$/'],
            'duration' => ['required', 'numeric', 'min:1', 'max:8', 'multiple_of:0.5'],
            'guests' => ['required', 'integer', 'min:1', 'max:2000'],
            'event_type' => ['required', 'string', 'in:'.implode(',', EventBooking::EVENT_TYPES)],
            'source' => ['nullable', 'string', 'in:'.implode(',', EventBooking::SOURCES)],
            'options' => ['nullable', 'array'],
            'options.*' => ['string', 'max:60'],
            'comment' => ['nullable', 'string', 'max:3000'],
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'max:40'],
            'email' => ['required', 'email', 'max:120'],
            'help_choose' => ['nullable', 'boolean'],
        ]);

        $restaurant = Restaurant::where('is_active', true)->findOrFail($data['restaurant_id']);

        $space = null;
        if (! empty($data['event_space_id'])) {
            $space = EventSpace::where('restaurant_id', $restaurant->id)->find($data['event_space_id']);
            if (! $space) {
                throw ValidationException::withMessages([
                    'event_space_id' => 'Выбранный зал не принадлежит этому ресторану.',
                ]);
            }

            $limit = $space->capacityFor($data['event_type'] ?? null);
            if ($data['guests'] > $limit) {
                throw ValidationException::withMessages([
                    'guests' => "Вместимость зала «{$space->name}» — {$limit} гостей.",
                ]);
            }

            // Зал должен подходить и снизу: 40 гостей не сажают в зал на 200 (§5.1).
            if ($data['guests'] < $space->minimum_guests) {
                throw ValidationException::withMessages([
                    'guests' => "Зал «{$space->name}» рассчитан минимум на {$space->minimum_guests} гостей.",
                ]);
            }
        } elseif ($data['guests'] > $restaurant->capacity) {
            throw ValidationException::withMessages([
                'guests' => "Вместимость ресторана — {$restaurant->capacity} гостей.",
            ]);
        }

        $startMinute = AvailabilityService::parseTime($data['start_time']);
        $durationMinutes = (int) round((float) $data['duration'] * 60);

        if ($startMinute === null || ! AvailabilityService::isValidStart($startMinute, $durationMinutes)) {
            throw ValidationException::withMessages(['start_time' => 'Недоступное время начала.']);
        }

        $endMinute = $startMinute + $durationMinutes;

        if ($availability->hasConflict($restaurant->id, $space?->id, $data['date'], $startMinute, $endMinute)) {
            throw ValidationException::withMessages([
                'start_time' => 'Это время уже занято подтвержденным мероприятием (с учетом технического перерыва между событиями). Выберите другое время.',
            ]);
        }

        $booking = DB::transaction(function () use ($data, $restaurant, $space, $startMinute, $endMinute, $durationMinutes) {
            $customer = Customer::firstOrCreate(
                ['company_id' => $restaurant->company_id, 'phone' => $data['phone']],
                ['name' => $data['name'], 'email' => $data['email']]
            );
            $customer->update(['name' => $data['name'], 'email' => $data['email']]);

            $booking = EventBooking::create([
                'public_id' => EventBooking::generatePublicId(),
                'company_id' => $restaurant->company_id,
                'restaurant_id' => $restaurant->id,
                'event_space_id' => $space?->id,
                'customer_id' => $customer->id,
                'date' => $data['date'],
                'start_time' => AvailabilityService::minutesToTime($startMinute),
                'end_time' => AvailabilityService::minutesToTime($endMinute),
                'duration_minutes' => $durationMinutes,
                'duration_hours' => (int) ceil($durationMinutes / 60),
                'guests' => $data['guests'],
                'seats' => $data['guests'],
                'event_type' => $data['event_type'],
                'source' => $data['source'] ?? 'website',
                'options' => $data['options'] ?? [],
                'comment' => $data['comment'] ?? null,
                'status' => 'NEW',
                'help_choose' => (bool) ($data['help_choose'] ?? false),
            ]);

            AppNotification::create([
                'company_id' => $restaurant->company_id,
                'user_id' => null,
                'type' => 'new_event',
                'title' => 'Новая заявка на мероприятие',
                'message' => "{$restaurant->name}: ".now()->parse($data['date'])->translatedFormat('j F').", {$data['guests']} гостей, {$data['name']}.",
                'entity_type' => EventBooking::class,
                'entity_id' => $booking->id,
            ]);

            return $booking;
        });

        return response()->json([
            'message' => 'Спасибо. Мы получили вашу заявку. Менеджер ресторана свяжется с вами для подтверждения деталей.',
            'data' => ['public_id' => $booking->public_id],
        ], 201);
    }

    public function contact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:120'],
            'message' => ['required', 'string', 'max:3000'],
        ]);

        if (empty($data['phone']) && empty($data['email'])) {
            throw ValidationException::withMessages([
                'phone' => 'Укажите телефон или email, чтобы мы могли с вами связаться.',
            ]);
        }

        $company = \App\Models\Company::query()->first();

        ContactMessage::create([...$data, 'company_id' => $company?->id, 'status' => 'NEW']);

        if ($company) {
            AppNotification::create([
                'company_id' => $company->id,
                'type' => 'contact_message',
                'title' => 'Новое обращение с сайта',
                'message' => mb_substr($data['message'], 0, 140),
            ]);
        }

        return response()->json(['message' => 'Спасибо! Мы получили ваше сообщение и скоро ответим.'], 201);
    }
}
