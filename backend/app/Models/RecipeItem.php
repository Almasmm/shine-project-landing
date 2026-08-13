<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RecipeItem extends Model
{
    // §7: нормы вводятся как фактический расход — без коэффициентов потерь.
    protected $fillable = ['menu_item_id', 'product_id', 'quantity'];

    protected $casts = ['quantity' => 'decimal:4'];

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'product_id');
    }
}
