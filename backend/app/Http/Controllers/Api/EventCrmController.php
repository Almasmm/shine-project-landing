<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Services\AvailabilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class EventCrmController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $bookings = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone,email', 'manager:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('event_space_id'), fn ($q, $s) => $q->where('event_space_id', $s))
            ->when($request->query('manager_id'), fn ($q, $m) => $q->where('manager_id', $m))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('public_id', 'like', "%{$s}%")
                ->orWhereHas('customer', fn ($c) => $c->where('name', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%"))))
            ->orderByDesc('date')->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($bookings);
    }

    public function calendar(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after_or_equal:from'],
        ]);

        $bookings = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereBetween('date', [$data['from'], $data['to']])
            ->whereNot('status', 'CANCELLED')
            ->orderBy('date')->orderBy('start_time')
            ->get();

        return response()->json(['data' => $bookings]);
    }

    public function show(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        return response()->json(['data' => $event->load(['restaurant:id,name', 'eventSpace:id,name,capacity', 'customer', 'manager:id,name'])]);
    }

    public function update(Request $request, EventBooking $event, AvailabilityService $availability): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'status' => ['sometimes', 'in:'.implode(',', EventBooking::STATUSES)],
            'event_space_id' => ['sometimes', 'nullable', 'integer', 'exists:event_spaces,id'],
            'date' => ['sometimes', 'date'],
            'start_time' => ['sometimes', 'regex:/^\d{2}:\d{2}$/'],
            'duration_hours' => ['sometimes', 'integer', 'min:1', 'max:12'],
            'guests' => ['sometimes', 'integer', 'min:1', 'max:2000'],
            'estimated_budget' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'agreed_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'deposit' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'final_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'manager_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'comment' => ['sometimes', 'nullable', 'string', 'max:3000'],
        ]);

        $old = $event->only(['status', 'estimated_budget', 'deposit', 'final_amount', 'date', 'start_time']);

        if (isset($data['event_space_id']) && $data['event_space_id']) {
            $belongs = \App\Models\EventSpace::where('restaurant_id', $event->restaurant_id)
                ->where('id', $data['event_space_id'])->exists();
            if (! $belongs) {
                throw ValidationException::withMessages(['event_space_id' => 'Зал не принадлежит этому ресторану.']);
            }
        }

        $event->fill($data);

        if (isset($data['start_time'])) {
            $startHour = (int) substr($data['start_time'], 0, 2);
            $event->start_time = sprintf('%02d:00:00', $startHour);
            $endHour = $startHour + $event->duration_hours;
            $event->end_time = $endHour >= 24 ? '23:59:59' : sprintf('%02d:00:00', $endHour);
        } elseif (isset($data['duration_hours'])) {
            $startHour = (int) substr((string) $event->start_time, 0, 2);
            $endHour = $startHour + (int) $data['duration_hours'];
            $event->end_time = $endHour >= 24 ? '23:59:59' : sprintf('%02d:00:00', $endHour);
        }

        // Confirming an event must never create an overlap in the same space.
        $willBeConfirmed = ($data['status'] ?? $event->status) === 'CONFIRMED';
        if ($willBeConfirmed) {
            $startHour = (int) substr((string) $event->start_time, 0, 2);
            $endHour = $startHour + (int) $event->duration_hours;

            if ($availability->hasConflict(
                $event->restaurant_id,
                $event->event_space_id,
                $event->date instanceof \Carbon\Carbon ? $event->date->toDateString() : (string) $event->date,
                $startHour,
                $endHour,
                $event->id,
            )) {
                throw ValidationException::withMessages([
                    'status' => 'Нельзя подтвердить: в этом зале уже есть подтвержденное мероприятие в это время.',
                ]);
            }
        }

        $event->save();

        if (($data['status'] ?? null) && $data['status'] !== $old['status']) {
            AuditLog::write('status_changed', EventBooking::class, $event->id, ['status' => $old['status']], ['status' => $event->status]);
        }

        return response()->json(['data' => $event->fresh(['restaurant:id,name', 'eventSpace:id,name', 'customer', 'manager:id,name'])]);
    }
}
