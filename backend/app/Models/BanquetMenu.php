<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Банкетное меню — пакет «цена за место» с составом по блюдам.
 * Цена и состав живут в версиях: изменение = новая версия, старые
 * версии неизменяемы, завершенные банкеты никогда не пересчитываются.
 */
class BanquetMenu extends Model
{
    use SoftDeletes;

    protected $fillable = ['company_id', 'restaurant_id', 'name', 'description', 'is_active', 'sort_order'];

    protected $casts = ['is_active' => 'boolean'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function versions(): HasMany
    {
        return $this->hasMany(BanquetMenuVersion::class)->orderByDesc('version');
    }

    public function currentVersion(): HasOne
    {
        return $this->hasOne(BanquetMenuVersion::class)->where('is_current', true);
    }
}
