<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Услуга на брони — со снапшотом имени/типа/цены на момент привязки. */
class EventBookingService extends Model
{
    protected $fillable = [
        'event_booking_id', 'service_id', 'name', 'type', 'price', 'quantity',
        'is_gift', 'gift_cost', 'covers_damage',
    ];

    protected $casts = [
        'price' => 'decimal:2', 'is_gift' => 'boolean',
        'gift_cost' => 'decimal:2', 'covers_damage' => 'boolean',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    /**
     * Стоимость строки для конкретной брони:
     * fixed — цена × количество; per_person — цена × места;
     * percent — процент от (базы − скидки).
     */
    public function totalFor(EventBooking $booking): float
    {
        // Фуршет в подарок (ТЗ §5.3): клиент не платит, но продукты и повар —
        // расход ресторана, он уходит в gift_cost и в затраты банкета.
        if ($this->is_gift) {
            return 0.0;
        }

        return match ($this->type) {
            'per_person' => round((float) $this->price * $booking->seatsTotal() * (int) $this->quantity, 2),
            'percent' => round(max($booking->baseAmount() - $booking->discountValue(), 0) * (float) $this->price / 100, 2),
            default => round((float) $this->price * (int) $this->quantity, 2),
        };
    }
}
