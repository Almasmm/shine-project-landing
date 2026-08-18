<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class EventSpace extends Model
{
    protected $fillable = [
        'restaurant_id', 'name', 'description', 'capacity', 'minimum_guests',
        'tables_count', 'image', 'is_active',
        // §3 ТЗ: у зала разный потолок под поминки (Ас) и под банкет.
        'capacity_memorial', 'capacity_banquet',
    ];

    protected $casts = ['is_active' => 'boolean'];

    /** Потолок мест для конкретного типа мероприятия (§3, §4 ТЗ). */
    public function capacityFor(?string $eventType): int
    {
        $limit = $eventType === 'AS'
            ? $this->capacity_memorial
            : $this->capacity_banquet;

        return (int) ($limit ?: $this->capacity);
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(EventBooking::class);
    }
}
