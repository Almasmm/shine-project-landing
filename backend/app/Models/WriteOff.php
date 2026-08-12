<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WriteOff extends Model
{
    public const REASONS = ['SPOILAGE', 'KITCHEN', 'STAFF_MEAL', 'DAMAGE', 'ERROR', 'OTHER'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'warehouse_id', 'number', 'reason',
        'comment', 'total_cost', 'date', 'created_by',
    ];

    protected $casts = ['date' => 'date:Y-m-d', 'total_cost' => 'decimal:2'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function warehouse(): BelongsTo
    {
        return $this->belongsTo(Warehouse::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(WriteOffItem::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public static function generateNumber(): string
    {
        $year = now()->format('Y');
        $last = static::where('number', 'like', "WO-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->number, -4)) + 1 : 1;

        return sprintf('WO-%s-%04d', $year, $seq);
    }
}
