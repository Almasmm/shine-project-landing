<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EventPayment extends Model
{
    /** Фазы: deposit | purchasing | final | refund. Метод: cash | card. */
    protected $fillable = [
        'company_id', 'event_booking_id', 'type', 'amount', 'method', 'account_id',
        'date', 'transaction_id', 'created_by',
    ];

    protected $casts = ['amount' => 'decimal:2', 'date' => 'date:Y-m-d'];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }
}
