<?php

namespace App\Services;

use App\Models\Company;
use App\Models\EventBooking;
use App\Models\Restaurant;
use Carbon\Carbon;

/**
 * Календарь залов: время с шагом 30 минут, между событиями в одном зале —
 * обязательный технический перерыв (по умолчанию 60 минут, настраивается
 * в companies.settings.booking_gap_minutes, минимум 30).
 */
class AvailabilityService
{
    /** Statuses that hold a slot: дата занята только после депозита (§5.2). */
    public const BLOCKING_STATUSES = ['CONFIRMED'];

    public const OPEN_MINUTE = 10 * 60;   // 10:00 — первый возможный старт

    public const CLOSE_MINUTE = 24 * 60;  // события заканчиваются не позже 24:00

    public const STEP_MINUTES = 30;

    public const DEFAULT_GAP_MINUTES = 60;

    public const MIN_GAP_MINUTES = 30;

    /**
     * Available start times for a restaurant/space at a given date and duration.
     *
     * @return array<int, array{time: string, available: bool}>
     */
    public function slotsFor(Restaurant $restaurant, string $date, int $durationMinutes, ?int $eventSpaceId = null): array
    {
        $slots = [];
        $isToday = Carbon::parse($date)->isToday();
        $nowMinute = now()->hour * 60 + now()->minute;

        for ($start = self::OPEN_MINUTE; $start + $durationMinutes <= self::CLOSE_MINUTE; $start += self::STEP_MINUTES) {
            $available = ! ($isToday && $start <= $nowMinute)
                && ! $this->hasConflict($restaurant->id, $eventSpaceId, $date, $start, $start + $durationMinutes);

            $slots[] = ['time' => sprintf('%02d:%02d', intdiv($start, 60), $start % 60), 'available' => $available];
        }

        return $slots;
    }

    /**
     * True when a blocking booking overlaps [startMinute, endMinute) for the
     * same space, including the mandatory gap between events. When no space
     * is chosen, the whole restaurant is checked.
     */
    public function hasConflict(int $restaurantId, ?int $eventSpaceId, string $date, int $startMinute, int $endMinute, ?int $ignoreBookingId = null): bool
    {
        $gap = $this->gapMinutes($restaurantId);

        $start = self::minutesToTime(max($startMinute - $gap, 0));
        $end = self::minutesToTime(min($endMinute + $gap, self::CLOSE_MINUTE));

        return EventBooking::where('restaurant_id', $restaurantId)
            ->whereIn('status', self::BLOCKING_STATUSES)
            ->whereDate('date', $date)
            ->when($eventSpaceId, fn ($q) => $q->where('event_space_id', $eventSpaceId))
            ->when($ignoreBookingId, fn ($q) => $q->where('id', '!=', $ignoreBookingId))
            ->where('start_time', '<', $end)
            ->where('end_time', '>', $start)
            ->exists();
    }

    /** Технический перерыв между событиями зала, из настроек компании. */
    public function gapMinutes(int $restaurantId): int
    {
        $companyId = Restaurant::whereKey($restaurantId)->value('company_id');
        $configured = (int) (Company::find($companyId)?->settings['booking_gap_minutes'] ?? self::DEFAULT_GAP_MINUTES);

        return max($configured, self::MIN_GAP_MINUTES);
    }

    /** 'HH:MM' → минуты от полуночи; null, если формат неверный. */
    public static function parseTime(string $time): ?int
    {
        if (! preg_match('/^(\d{2}):(\d{2})$/', $time, $m)) {
            return null;
        }
        $minutes = (int) $m[1] * 60 + (int) $m[2];

        return $minutes < self::CLOSE_MINUTE ? $minutes : null;
    }

    /** Минуты от полуночи → 'HH:MM:SS' для TIME-колонки; 24:00 хранится как 23:59:59. */
    public static function minutesToTime(int $minutes): string
    {
        if ($minutes >= self::CLOSE_MINUTE) {
            return '23:59:59';
        }

        return sprintf('%02d:%02d:00', intdiv($minutes, 60), $minutes % 60);
    }

    /** TIME-значение из БД → минуты от полуночи (23:59:59 → 24:00). */
    public static function timeToMinutes(string $time): int
    {
        [$h, $m, $s] = array_pad(array_map('intval', explode(':', $time)), 3, 0);
        if ($h === 23 && $m === 59 && $s === 59) {
            return self::CLOSE_MINUTE;
        }

        return $h * 60 + $m;
    }

    /** Валидация старта: попадание в сетку и рабочие границы дня. */
    public static function isValidStart(int $startMinute, int $durationMinutes): bool
    {
        return $startMinute % self::STEP_MINUTES === 0
            && $durationMinutes % self::STEP_MINUTES === 0
            && $durationMinutes > 0
            && $startMinute >= self::OPEN_MINUTE
            && $startMinute + $durationMinutes <= self::CLOSE_MINUTE;
    }
}
