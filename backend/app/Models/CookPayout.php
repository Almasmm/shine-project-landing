<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Выплата поварам по одному банкету (§11.5): гости × ставка за гостя.
 * Ставка и число гостей фиксируются на момент выплаты — пересмотр ставки
 * не должен переписывать уже закрытые месяцы.
 */
class CookPayout extends Model
{
    protected $fillable = [
        'company_id', 'restaurant_id', 'event_booking_id',
        'guests', 'rate_per_guest', 'amount', 'transaction_id', 'paid_at', 'created_by',
    ];

    protected $casts = [
        'rate_per_guest' => 'decimal:2',
        'amount' => 'decimal:2',
        'paid_at' => 'datetime',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }
}
