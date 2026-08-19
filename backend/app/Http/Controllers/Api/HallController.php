<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\EventBooking;
use App\Models\EventSpace;
use App\Models\Restaurant;
use App\Support\Period;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Зал как самостоятельный объект (§3 ТЗ: сеть → ресторан → зал → мероприятие).
 *
 * По каждому залу ведется отдельный календарь бронирования и отдельный
 * журнал банкетов, поэтому у зала своя страница: из карточки ресторана
 * в два клика видно конкретный банкет в конкретном зале.
 */
class HallController extends Controller
{
    use ResolvesRestaurantScope;

    /** Карточка зала: границы, загрузка, деньги, календарь и журнал. */
    public function show(Request $request, int $hallId): JsonResponse
    {
        Gate::authorize('view-events');

        $hall = EventSpace::with('restaurant:id,name,slug,seats_per_table')->findOrFail($hallId);
        $this->assertRestaurantAccess($request, $hall->restaurant_id);

        $period = Period::fromRequest($request);

        return response()->json(['data' => [
            'hall' => [
                'id' => $hall->id,
                'name' => $hall->name,
                'description' => $hall->description,
                'image' => $hall->image,
                'is_active' => (bool) $hall->is_active,
                'tables_count' => $hall->tables_count,
                'seats_per_table' => $hall->restaurant?->seats_per_table,
                // §3: границы зависят от типа мероприятия; null = не проводятся.
                'capacity_memorial' => $hall->capacity_memorial,
                'capacity_banquet' => $hall->capacity_banquet,
                'min_guests_memorial' => $hall->min_guests_memorial,
                'min_guests_banquet' => $hall->min_guests_banquet,
                'restaurant' => $hall->restaurant?->only(['id', 'name', 'slug']),
            ],
            'period' => ['from' => $period->fromDate(), 'to' => $period->toDate()],
            'metrics' => $this->metrics($hall, $period),
            'upcoming' => $this->bookingPayload(
                $this->bookings($hall)
                    ->whereIn('status', ['NEW', 'CONTACTED', 'VISITED', 'AGREED', 'CONFIRMED'])
                    ->where('date', '>=', now()->toDateString())
                    ->orderBy('date')->orderBy('start_time')
                    ->limit(8)->get()
            ),
            'journal' => $this->bookingPayload(
                $this->bookings($hall)
                    ->whereBetween('date', [$period->fromDate(), $period->toDate()])
                    ->orderByDesc('date')->orderByDesc('start_time')
                    ->limit(100)->get()
            ),
        ]]);
    }

    /**
     * Сводка по залам ресторана: ближайшая дата, загрузка и результат за
     * период. Занимает на карточке ресторана место «ближайших мероприятий»,
     * которые переехали на страницу зала.
     */
    public function summary(Request $request, int $restaurantId): JsonResponse
    {
        Gate::authorize('view-events');
        $this->assertRestaurantAccess($request, $restaurantId);

        $restaurant = Restaurant::findOrFail($restaurantId);
        $period = Period::fromRequest($request);

        $halls = EventSpace::where('restaurant_id', $restaurant->id)
            ->orderByDesc('is_active')->orderBy('name')
            ->get()
            ->map(function (EventSpace $hall) use ($period) {
                $next = $this->bookings($hall)
                    ->whereIn('status', ['AGREED', 'CONFIRMED'])
                    ->where('date', '>=', now()->toDateString())
                    ->orderBy('date')->orderBy('start_time')
                    ->first();

                return [
                    'id' => $hall->id,
                    'name' => $hall->name,
                    'is_active' => (bool) $hall->is_active,
                    'capacity_memorial' => $hall->capacity_memorial,
                    'capacity_banquet' => $hall->capacity_banquet,
                    'min_guests_memorial' => $hall->min_guests_memorial,
                    'min_guests_banquet' => $hall->min_guests_banquet,
                    'next_event' => $next ? [
                        'id' => $next->id,
                        'date' => $next->date->toDateString(),
                        'start_time' => $next->start_time,
                        'customer' => $next->customer?->name,
                        'seats' => $next->seatsTotal(),
                    ] : null,
                    ...$this->metrics($hall, $period),
                ];
            });

        return response()->json(['data' => [
            'period' => ['from' => $period->fromDate(), 'to' => $period->toDate()],
            'halls' => $halls,
        ]]);
    }

    /** Загрузка и деньги зала за период. */
    private function metrics(EventSpace $hall, Period $period): array
    {
        $days = max($period->lengthInDays(), 1);

        $bookings = $this->bookings($hall)
            ->with('report:id,event_booking_id,revenue_total,gross_margin,net_profit')
            ->whereIn('status', ['CONFIRMED', 'COMPLETED'])
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->get();

        return [
            'banquets' => $bookings->count(),
            'seats_served' => (int) $bookings->sum(fn (EventBooking $b) => $b->seatsTotal()),
            // День зала вмещает два события — дневное и вечернее.
            'day_utilization' => round($bookings->pluck('date')->unique()->count() / $days * 100, 1),
            'slot_utilization' => round(min($bookings->count() / ($days * 2), 1) * 100, 1),
            'revenue' => round((float) $bookings->sum(fn ($b) => (float) ($b->report?->revenue_total ?? 0)), 2),
            'gross_margin' => round((float) $bookings->sum(fn ($b) => (float) ($b->report?->gross_margin ?? 0)), 2),
            'net_profit' => round((float) $bookings->sum(fn ($b) => (float) ($b->report?->net_profit ?? 0)), 2),
        ];
    }

    private function bookings(EventSpace $hall)
    {
        return EventBooking::with(['customer:id,name,phone', 'menuVersion.menu:id,name'])
            ->where('event_space_id', $hall->id);
    }

    private function bookingPayload($bookings): array
    {
        return $bookings->map(fn (EventBooking $b) => [
            'id' => $b->id,
            'public_id' => $b->public_id,
            'date' => $b->date->toDateString(),
            'start_time' => $b->start_time,
            'end_time' => $b->end_time,
            'event_type' => $b->event_type,
            'status' => $b->status,
            'seats' => $b->seatsTotal(),
            'customer' => $b->customer?->name,
            'customer_phone' => $b->customer?->phone,
            'menu' => $b->menuVersion?->menu?->name,
            'invoice_total' => $b->invoiceTotal(),
            'balance' => $b->balance(),
        ])->values()->all();
    }
}
