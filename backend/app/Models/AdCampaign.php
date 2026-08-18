<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Рекламная кампания (таргет) — ТЗ, Этап 1: «есть аккаунт таргета и можно
 * его включить и сразу видеть аналитику по таргету по социальным сетям».
 *
 * Расход по каналу за период кладется рядом с лидами того же канала:
 * владелец видит стоимость лида, стоимость брони и возврат на рекламу.
 */
class AdCampaign extends Model
{
    public const CHANNELS = ['instagram', 'facebook', '2gis', 'referral', 'other'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'channel', 'name',
        'date_from', 'date_to', 'spend', 'reach', 'clicks', 'note', 'created_by',
    ];

    protected $casts = [
        'date_from' => 'date:Y-m-d',
        'date_to' => 'date:Y-m-d',
        'spend' => 'decimal:2',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }
}
