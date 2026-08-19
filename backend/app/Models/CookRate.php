<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Ставка поваров «за гостя» (§5.9). Меняется во времени — история
 * обязательна, банкет считается по ставке, действовавшей на его дату.
 */
class CookRate extends Model
{
    protected $fillable = ['company_id', 'restaurant_id', 'rate_per_guest', 'valid_from', 'created_by'];

    protected $casts = ['rate_per_guest' => 'decimal:2', 'valid_from' => 'date:Y-m-d'];

    /** Ставка может быть общей на сеть — тогда ресторан не указан. */
    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    /** Действующая ставка ресторана на дату (ресторанная важнее общей). */
    public static function rateFor(int $companyId, ?int $restaurantId, string $date): float
    {
        $specific = static::where('company_id', $companyId)
            ->where('restaurant_id', $restaurantId)
            ->where('valid_from', '<=', $date)
            ->orderByDesc('valid_from')
            ->value('rate_per_guest');

        if ($specific !== null) {
            return (float) $specific;
        }

        return (float) (static::where('company_id', $companyId)
            ->whereNull('restaurant_id')
            ->where('valid_from', '<=', $date)
            ->orderByDesc('valid_from')
            ->value('rate_per_guest') ?? 0);
    }
}
