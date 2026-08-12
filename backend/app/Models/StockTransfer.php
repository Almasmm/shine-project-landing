<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class StockTransfer extends Model
{
    public const STATUSES = ['DRAFT', 'REQUESTED', 'APPROVED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED'];

    protected $fillable = ['company_id', 'from_warehouse_id', 'to_warehouse_id', 'number', 'status', 'note', 'created_by', 'shipped_at', 'received_at'];

    protected $casts = ['shipped_at' => 'datetime', 'received_at' => 'datetime'];

    public function fromWarehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class, 'from_warehouse_id');
    }

    public function toWarehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class, 'to_warehouse_id');
    }

    public function items(): HasMany
    {
        return $this->hasMany(StockTransferItem::class);
    }

    public static function generateNumber(): string
    {
        $year = now()->format('Y');
        $last = static::where('number', 'like', "TR-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->number, -4)) + 1 : 1;

        return sprintf('TR-%s-%04d', $year, $seq);
    }
}
