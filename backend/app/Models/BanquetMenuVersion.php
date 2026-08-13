<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BanquetMenuVersion extends Model
{
    protected $fillable = [
        'banquet_menu_id', 'version', 'price_per_seat', 'valid_from', 'valid_to',
        'note', 'is_current', 'created_by',
    ];

    protected $casts = [
        'price_per_seat' => 'decimal:2',
        'valid_from' => 'date:Y-m-d',
        'valid_to' => 'date:Y-m-d',
        'is_current' => 'boolean',
    ];

    public function menu(): BelongsTo
    {
        return $this->belongsTo(BanquetMenu::class, 'banquet_menu_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(BanquetMenuVersionItem::class)->orderBy('sort_order');
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(EventBooking::class);
    }
}
