<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Штучная единица имущества: конкретный LED-экран, а не «экраны, 3 шт».
 *
 * У такой позиции есть инвентарный номер, состояние и место хранения.
 * Перемещение между ресторанами — смена места у этой единицы, а не
 * списание количества с одного склада на другой.
 *
 * Износ — факт, который фиксирует администратор (ответ на Н24: норму
 * естественного боя заказчик отменил), поэтому состояние меняется
 * вручную и никакой формулой не считается.
 */
class AssetUnit extends Model
{
    /** Рабочее → требует ремонта → в ремонте → списано. */
    public const CONDITIONS = ['WORKING', 'NEEDS_REPAIR', 'IN_REPAIR', 'DECOMMISSIONED'];

    protected $fillable = [
        'company_id', 'asset_id', 'restaurant_id', 'inventory_number',
        'condition', 'note', 'decommissioned_at',
    ];

    protected $casts = ['decommissioned_at' => 'date:Y-m-d'];

    public function asset(): BelongsTo
    {
        return $this->belongsTo(Asset::class);
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function breakages(): HasMany
    {
        return $this->hasMany(AssetBreakage::class);
    }

    public function isInService(): bool
    {
        return $this->condition !== 'DECOMMISSIONED';
    }
}
