<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Услуга на брони — со снапшотом имени/типа/цены на момент привязки. */
class EventBookingService extends Model
{
    protected $fillable = ['event_booking_id', 'service_id', 'name', 'type', 'price', 'quantity'];

    protected $casts = ['price' => 'decimal:2'];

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
        return match ($this->type) {
            'per_person' => round((float) $this->price * $booking->seatsTotal() * (int) $this->quantity, 2),
            'percent' => round(max($booking->baseAmount() - $booking->discountValue(), 0) * (float) $this->price / 100, 2),
            default => round((float) $this->price * (int) $this->quantity, 2),
        };
    }
}
