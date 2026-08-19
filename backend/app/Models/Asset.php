<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Каталог имущества (§12.2 ТЗ): что это и сколько стоит замена.
 *
 * Где и сколько — отдельно: количественные позиции лежат в asset_stocks
 * по ресторанам, штучные — в asset_units поштучно. Смешивать эти природы
 * в одной строке нельзя: «LED-экран — 1 шт, бой 9» модель раньше
 * позволяла записать, хотя это бессмыслица.
 */
class Asset extends Model
{
    use SoftDeletes;

    public const CATEGORIES = ['dishware', 'textile', 'furniture', 'equipment', 'electronics'];

    /** bulk — считаем количеством; unit — ведём поштучно с номерами. */
    public const TRACKING = ['bulk', 'unit'];

    protected $fillable = [
        'company_id', 'name', 'category', 'tracking', 'replacement_cost', 'note',
    ];

    protected $casts = ['replacement_cost' => 'decimal:2'];

    public function stocks(): HasMany
    {
        return $this->hasMany(AssetStock::class);
    }

    public function units(): HasMany
    {
        return $this->hasMany(AssetUnit::class);
    }

    public function isUnitTracked(): bool
    {
        return $this->tracking === 'unit';
    }

    /** Сколько всего в сети: то, чего раньше нельзя было спросить. */
    public function totalQuantity(): int
    {
        return $this->isUnitTracked()
            ? $this->units()->whereNot('condition', 'DECOMMISSIONED')->count()
            : (int) $this->stocks()->sum('quantity');
    }

    public function breakages(): HasMany
    {
        return $this->hasMany(AssetBreakage::class);
    }
}
