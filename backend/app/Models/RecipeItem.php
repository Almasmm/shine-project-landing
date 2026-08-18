<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RecipeItem extends Model
{
    // Норма вводится ЧИСТЫМ весом на порцию (как в примере ТЗ: 100 г картофеля
    // на тарелку). waste_percent — отход при чистке: «чистыми 800 граммов
    // на стол, но с учетом грязного веса это 1 килограмм» (ТЗ, Блок 3).
    protected $fillable = ['menu_item_id', 'product_id', 'quantity', 'waste_percent'];

    protected $casts = ['quantity' => 'decimal:4', 'waste_percent' => 'decimal:2'];

    /**
     * Грязная (закупочная) норма на порцию: сколько продукта реально нужно
     * купить, чтобы после чистки осталась чистая норма.
     */
    public function grossQuantity(): float
    {
        $waste = min(max((float) $this->waste_percent, 0), 95);

        return round((float) $this->quantity / (1 - $waste / 100), 4);
    }

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'product_id');
    }
}
