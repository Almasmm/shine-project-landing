<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Остаток количественной позиции имущества в конкретном ресторане.
 *
 * Каталог отвечает на вопрос «что это», остаток — на «где и сколько».
 * Раньше это жило одной строкой, поэтому «Бокал для шампанского» лежал
 * трижды, а суммы по сети не существовало.
 */
class AssetStock extends Model
{
    protected $fillable = ['asset_id', 'restaurant_id', 'quantity', 'broken_quantity'];

    public function asset(): BelongsTo
    {
        return $this->belongsTo(Asset::class);
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    /** Целых единиц: бой из наличия не вычитается, он учитывается рядом. */
    public function working(): int
    {
        return max((int) $this->quantity - (int) $this->broken_quantity, 0);
    }
}
