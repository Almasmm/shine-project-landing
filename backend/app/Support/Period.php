<?php

namespace App\Support;

use Carbon\Carbon;
use Illuminate\Http\Request;

class Period
{
    public function __construct(
        public Carbon $from,
        public Carbon $to,
    ) {
    }

    /**
     * Resolve a reporting period from request params:
     * either preset=today|yesterday|7d|30d|month|last_month|year, or date_from/date_to.
     */
    public static function fromRequest(Request $request): self
    {
        $preset = $request->query('preset');
        $today = Carbon::today();

        if ($request->filled('date_from') && $request->filled('date_to')) {
            return new self(
                Carbon::parse($request->query('date_from'))->startOfDay(),
                Carbon::parse($request->query('date_to'))->endOfDay(),
            );
        }

        return match ($preset) {
            'today' => new self($today->copy(), $today->copy()->endOfDay()),
            'yesterday' => new self($today->copy()->subDay(), $today->copy()->subDay()->endOfDay()),
            '7d' => new self($today->copy()->subDays(6), $today->copy()->endOfDay()),
            'month' => new self($today->copy()->startOfMonth(), $today->copy()->endOfDay()),
            'last_month' => new self(
                $today->copy()->subMonthNoOverflow()->startOfMonth(),
                $today->copy()->subMonthNoOverflow()->endOfMonth(),
            ),
            'year' => new self($today->copy()->startOfYear(), $today->copy()->endOfDay()),
            default => new self($today->copy()->subDays(29), $today->copy()->endOfDay()), // 30d
        };
    }

    /**
     * The comparable previous period of the same length, ending right before this one.
     */
    public function previous(): self
    {
        $days = (int) $this->from->diffInDays($this->to) + 1;

        return new self(
            $this->from->copy()->subDays($days),
            $this->from->copy()->subDay()->endOfDay(),
        );
    }

    public function fromDate(): string
    {
        return $this->from->toDateString();
    }

    public function toDate(): string
    {
        return $this->to->toDateString();
    }

    public function lengthInDays(): int
    {
        return (int) $this->from->diffInDays($this->to) + 1;
    }
}
