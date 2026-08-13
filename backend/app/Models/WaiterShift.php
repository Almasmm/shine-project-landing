<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Смена официанта на банкете: столы + подиум, явка, оплата.
 * Ставки снапшотятся при назначении — история не дрейфует.
 */
class WaiterShift extends Model
{
    public const ATTENDANCE = ['PLANNED', 'SHOWED', 'NO_SHOW'];

    protected $fillable = [
        'company_id', 'event_booking_id', 'waiter_id', 'tables_assigned',
        'serves_podium', 'attendance', 'rate_per_table', 'podium_pay',
        'bonus', 'penalty', 'payment', 'note', 'paid_at', 'transaction_id',
    ];

    protected $casts = [
        'serves_podium' => 'boolean',
        'rate_per_table' => 'decimal:2', 'podium_pay' => 'decimal:2',
        'bonus' => 'decimal:2', 'penalty' => 'decimal:2', 'payment' => 'decimal:2',
        'paid_at' => 'datetime',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function waiter(): BelongsTo
    {
        return $this->belongsTo(Waiter::class);
    }

    /**
     * Оплата смены: столы × ставка + подиум + премия − штраф.
     * Неявка не оплачивается (штраф остается зафиксированным фактом).
     */
    public function computePayment(): float
    {
        if ($this->attendance === 'NO_SHOW') {
            return 0.0;
        }

        return round(
            (int) $this->tables_assigned * (float) $this->rate_per_table
            + ($this->serves_podium ? (float) $this->podium_pay : 0)
            + (float) $this->bonus
            - (float) $this->penalty,
            2
        );
    }

    public function isPaid(): bool
    {
        return $this->paid_at !== null;
    }
}
