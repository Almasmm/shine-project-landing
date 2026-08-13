<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Лист ожидания на занятую дату (§5.2): при отмене основной брони
 * администратор получает уведомление о ждущих клиентах.
 */
class WaitlistEntry extends Model
{
    public const STATUSES = ['WAITING', 'NOTIFIED', 'CONVERTED', 'CANCELLED'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'event_space_id', 'customer_id',
        'date', 'desired_start', 'desired_end', 'guests', 'note', 'status', 'created_by',
    ];

    protected $casts = ['date' => 'date:Y-m-d'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function eventSpace(): BelongsTo
    {
        return $this->belongsTo(EventSpace::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
