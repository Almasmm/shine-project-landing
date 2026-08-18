<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * История закупочной цены продукта (ТЗ, Блок 3): «Цены продуктов на сегодня
 * или сразу на закуп пишет хозяин ресторана, чтобы было прозрачно. А чек от
 * поставщиков отправляется хозяину, и хозяин сразу пишет и обновляет цены
 * поставщиков. И исходя от этого при заполнении отчета сразу составляется
 * калькуляция».
 */
class ProductPriceHistory extends Model
{
    protected $table = 'product_price_history';

    protected $fillable = [
        'company_id', 'product_id', 'supplier_id', 'price', 'previous_price',
        'effective_date', 'source', 'note', 'created_by',
    ];

    protected $casts = [
        'price' => 'decimal:4',
        'previous_price' => 'decimal:4',
        'effective_date' => 'date:Y-m-d',
    ];

    public function product(): BelongsTo
    {
        return $this->belongsTo(InventoryProduct::class, 'product_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
