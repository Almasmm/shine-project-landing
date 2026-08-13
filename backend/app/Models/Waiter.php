<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Официант (§5.8): без аккаунта и логина — явку отмечает администратор.
 * Ставка за стол фиксированная; подиум — доп. назначение с доплатой.
 */
class Waiter extends Model
{
    use SoftDeletes;

    public const STATUSES = ['REGULAR', 'OCCASIONAL', 'BLACKLISTED'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'name', 'phone', 'status',
        'rate_per_table', 'podium_rate', 'note',
    ];

    protected $casts = ['rate_per_table' => 'decimal:2', 'podium_rate' => 'decimal:2'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function shifts(): HasMany
    {
        return $this->hasMany(WaiterShift::class);
    }

    public function isBlacklisted(): bool
    {
        return $this->status === 'BLACKLISTED';
    }
}
