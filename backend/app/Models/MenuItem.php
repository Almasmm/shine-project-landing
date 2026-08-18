<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class MenuItem extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'company_id', 'restaurant_id', 'category_id', 'name', 'description', 'price', 'image', 'is_active',
    ];

    protected $casts = ['price' => 'decimal:2', 'is_active' => 'boolean'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(MenuCategory::class, 'category_id');
    }

    public function recipeItems(): HasMany
    {
        return $this->hasMany(RecipeItem::class);
    }

    /**
     * Себестоимость порции. Норма вводится чистым весом, а ресторан платит
     * за грязный: 800 г чистыми при 20% отхода — это 1 кг закупа (ТЗ, Блок 3).
     */
    public function foodCost(): float
    {
        return (float) $this->recipeItems->sum(
            fn (RecipeItem $item) => $item->grossQuantity() * (float) ($item->product?->avg_price ?? 0)
        );
    }
}
