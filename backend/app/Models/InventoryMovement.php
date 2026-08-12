<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InventoryMovement extends Model
{
    public const TYPES = ['RECEIPT', 'ISSUE', 'SALE_CONSUMPTION', 'WRITE_OFF', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT', 'INVENTORY_SURPLUS', 'INVENTORY_SHORTAGE', 'PRODUCTION_IN', 'PRODUCTION_OUT', 'RETURN'];

    protected $fillable = [
        'company_id', 'warehouse_id', 'product_id', 'type', 'quantity', 'unit_cost',
        'total_cost', 'reference_type', 'reference_id', 'note', 'created_by',
    ];

    protected $casts = ['quantity' => 'decimal:3', 'unit_cost' => 'decimal:4', 'total_cost' => 'decimal:2'];

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'product_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
