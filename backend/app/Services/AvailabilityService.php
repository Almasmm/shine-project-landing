<?php

namespace App\Services;

use App\Models\EventBooking;
use App\Models\Restaurant;
use Carbon\Carbon;

class AvailabilityService
{
    /** Statuses that block a time slot. */
    public const BLOCKING_STATUSES = ['CONFIRMED'];

    /** Event start hours offered to the public site. */
    public const START_HOURS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

    /** Latest hour an event may end (23:59 -> use 24). */
    public const CLOSING_HOUR = 24;

    /**
     * Available start times for a restaurant/space at a given date and duration.
     *
     * @return array<int, array{time: string, available: bool}>
     */
    public function slotsFor(Restaurant $restaurant, string $date, int $durationHours, ?int $eventSpaceId = null): array
    {
        $slots = [];
        $isToday = Carbon::parse($date)->isToday();
        $nowHour = now()->hour;

        foreach (self::START_HOURS as $hour) {
            $available = true;

            if ($hour + $durationHours > self::CLOSING_HOUR) {
                $available = false;
            }

            if ($available && $isToday && $hour <= $nowHour) {
                $available = false;
            }

            if ($available && $this->hasConflict($restaurant->id, $eventSpaceId, $date, $hour, $hour + $durationHours)) {
                $available = false;
            }

            $slots[] = ['time' => sprintf('%02d:00', $hour), 'available' => $available];
        }

        return $slots;
    }

    /**
     * True when a confirmed booking overlaps [startHour, endHour) for the same space.
     * When no space is chosen, the whole restaurant is checked.
     */
    public function hasConflict(int $restaurantId, ?int $eventSpaceId, string $date, int $startHour, int $endHour, ?int $ignoreBookingId = null): bool
    {
        $start = sprintf('%02d:00:00', $startHour);
        $end = $endHour >= 24 ? '23:59:59' : sprintf('%02d:00:00', $endHour);

        return EventBooking::where('restaurant_id', $restaurantId)
            ->whereIn('status', self::BLOCKING_STATUSES)
            ->whereDate('date', $date)
            ->when($eventSpaceId, fn ($q) => $q->where('event_space_id', $eventSpaceId))
            ->when($ignoreBookingId, fn ($q) => $q->where('id', '!=', $ignoreBookingId))
            ->where('start_time', '<', $end)
            ->where('end_time', '>', $start)
            ->exists();
    }
}
