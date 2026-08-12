<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderItem extends Model
{
    public $timestamps = false;

    protected $fillable = ['order_id', 'menu_item_id', 'quantity', 'price', 'discount', 'total', 'unit_cost', 'cost_total'];

    protected $casts = ['price' => 'decimal:2', 'discount' => 'decimal:2', 'total' => 'decimal:2', 'unit_cost' => 'decimal:4', 'cost_total' => 'decimal:2'];

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }
}
