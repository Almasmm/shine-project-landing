<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InventoryCount extends Model
{
    public const STATUSES = ['DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];

    protected $fillable = [
        'company_id', 'warehouse_id', 'number', 'date', 'status',
        'surplus_value', 'shortage_value', 'created_by',
    ];

    protected $casts = ['date' => 'date:Y-m-d', 'surplus_value' => 'decimal:2', 'shortage_value' => 'decimal:2'];

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(InventoryCountItem::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public static function generateNumber(): string
    {
        $year = now()->format('Y');
        $last = static::where('number', 'like', "IC-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->number, -4)) + 1 : 1;

        return sprintf('IC-%s-%04d', $year, $seq);
    }
}
