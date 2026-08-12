<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RecipeItem extends Model
{
    protected $fillable = ['menu_item_id', 'product_id', 'quantity', 'gross_quantity', 'waste_percent'];

    protected $casts = ['quantity' => 'decimal:4', 'gross_quantity' => 'decimal:4', 'waste_percent' => 'decimal:2'];

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'product_id');
    }
}
