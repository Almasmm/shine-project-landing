<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductRecipeItem extends Model
{
    protected $fillable = ['product_id', 'ingredient_id', 'quantity'];

    protected $casts = ['quantity' => 'decimal:4'];

    public function ingredient(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'ingredient_id');
    }
}
