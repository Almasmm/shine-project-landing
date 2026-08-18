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
        // «Берет и забывает отдавать хозяину эти деньги» — фиксируем передачу.
        'handed_over_at', 'handed_over_by', 'handed_over_note',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'date' => 'date:Y-m-d',
        'handed_over_at' => 'datetime',
    ];

    /** Наличные на руках администратора: получены, но владельцу не переданы. */
    public function isPendingHandover(): bool
    {
        return $this->method === 'cash'
            && $this->type !== 'refund'
            && $this->handed_over_at === null;
    }

    public function handedOverBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handed_over_by');
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }
}
