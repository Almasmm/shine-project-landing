<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Order extends Model
{
    public const STATUSES = ['OPEN', 'CLOSED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'number', 'date', 'hour', 'guests', 'payment_method',
        'subtotal', 'discount', 'service_charge', 'refund', 'total', 'cogs_total',
        'status', 'opened_at', 'closed_at', 'waiter_name', 'table_number', 'refund_reason',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d',
        'subtotal' => 'decimal:2',
        'discount' => 'decimal:2',
        'refund' => 'decimal:2',
        'total' => 'decimal:2',
        'service_charge' => 'decimal:2',
        'cogs_total' => 'decimal:2',
        'opened_at' => 'datetime',
        'closed_at' => 'datetime',
    ];

    public static function generateNumber(): string
    {
        $prefix = 'ORD-'.now()->format('ymd');
        $last = static::where('number', 'like', "{$prefix}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->number, -4)) + 1 : 1;

        return sprintf('%s-%04d', $prefix, $seq);
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class);
    }

    public function payments(): HasMany
    {
        return $this->hasMany(OrderPayment::class);
    }
}
