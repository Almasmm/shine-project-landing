<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class InventoryProduct extends Model
{
    use SoftDeletes;

    public const UNITS = ['kg', 'g', 'l', 'ml', 'pcs'];

    protected $fillable = [
        'company_id', 'category_id', 'name', 'sku', 'unit', 'min_stock',
        'avg_price', 'preferred_supplier_id', 'is_active', 'is_semi_finished',
        // §5.6.7: «2 ящика колы» разворачиваются в бутылки при заказе.
        'package_name', 'units_per_package',
    ];

    protected $casts = ['min_stock' => 'decimal:3', 'avg_price' => 'decimal:4', 'is_active' => 'boolean', 'is_semi_finished' => 'boolean'];

    public function category(): BelongsTo
    {
        return $this->belongsTo(InventoryCategory::class, 'category_id');
    }

    public function preferredSupplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'preferred_supplier_id');
    }

    public function stocks(): HasMany
    {
        return $this->hasMany(InventoryStock::class, 'product_id');
    }

    public function movements(): HasMany
    {
        return $this->hasMany(InventoryMovement::class, 'product_id');
    }

    public function productionRecipe(): HasMany
    {
        return $this->hasMany(ProductRecipeItem::class, 'product_id');
    }
}
