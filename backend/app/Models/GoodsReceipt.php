<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GoodsReceipt extends Model
{
    protected $fillable = [
        'company_id', 'purchase_order_id', 'warehouse_id', 'number',
        'received_at', 'received_by', 'total', 'note',
    ];

    protected $casts = ['received_at' => 'datetime', 'total' => 'decimal:2'];

    public function order(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'purchase_order_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(GoodsReceiptItem::class);
    }

    public function receiver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
    }

    public static function generateNumber(): string
    {
        $year = now()->format('Y');
        $last = static::where('number', 'like', "GR-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->number, -4)) + 1 : 1;

        return sprintf('GR-%s-%04d', $year, $seq);
    }
}
