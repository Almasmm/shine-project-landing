<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Товар клиента (§5.7): мясо на бешбармак, алкоголь, соки, расходники.
 * Собственность клиента — никогда не входит в себестоимость ресторана.
 */
class ClientGood extends Model
{
    public const CATEGORIES = ['meat', 'alcohol', 'drinks', 'supplies', 'other'];

    protected $fillable = [
        'company_id', 'event_booking_id', 'name', 'category', 'quantity', 'unit',
        'is_counted', 'handed_over_by', 'accepted_by', 'planned_for', 'received_at',
        'returned_quantity', 'returned_at', 'empty_bottles', 'moved_to_stock', 'note',
    ];

    protected $casts = [
        'quantity' => 'decimal:3',
        'returned_quantity' => 'decimal:3',
        'is_counted' => 'boolean',
        'moved_to_stock' => 'boolean',
        'planned_for' => 'date:Y-m-d',
        'received_at' => 'datetime',
        'returned_at' => 'datetime',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function acceptedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'accepted_by');
    }
}
