<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Услуга-доп к банкету (§4 Service): фиксированная сумма, цена за человека
 * или процент от счета (сервисный сбор — в кассу ресторана, §5.9).
 */
class Service extends Model
{
    use SoftDeletes;

    public const TYPES = ['fixed', 'per_person', 'percent'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'name', 'type', 'price', 'is_active', 'sort_order',
        // Сервисный сбор 10 000 ₸ (ТЗ, Этап 7): обязателен, невозвратный,
        // покрывает бой имущества; сверх суммы — доначисление клиенту.
        'is_mandatory', 'covers_damage', 'is_refundable',
    ];

    protected $casts = [
        'price' => 'decimal:2',
        'is_active' => 'boolean',
        'is_mandatory' => 'boolean',
        'covers_damage' => 'boolean',
        'is_refundable' => 'boolean',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }
}
