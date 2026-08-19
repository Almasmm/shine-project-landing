<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Бой/износ имущества; штраф клиенту попадает в отчет банкета доп. строкой. */
class AssetBreakage extends Model
{
    protected $fillable = [
        'company_id', 'asset_id', 'asset_unit_id', 'event_booking_id', 'quantity',
        'charge_client', 'penalty_amount', 'note', 'created_by',
    ];

    protected $casts = ['charge_client' => 'boolean', 'penalty_amount' => 'decimal:2'];

    public function asset(): BelongsTo
    {
        return $this->belongsTo(Asset::class);
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    /** Для штучной позиции — какая именно единица сломана. */
    public function unit(): BelongsTo
    {
        return $this->belongsTo(AssetUnit::class, 'asset_unit_id');
    }
}
