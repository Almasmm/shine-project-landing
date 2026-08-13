<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Имущество ресторана: посуда, текстиль, мебель, техника (§4 Inventory). */
class Asset extends Model
{
    use SoftDeletes;

    public const CATEGORIES = ['dishware', 'textile', 'furniture', 'equipment', 'electronics'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'name', 'category', 'quantity',
        'broken_quantity', 'replacement_cost', 'note',
    ];

    protected $casts = ['replacement_cost' => 'decimal:2'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function breakages(): HasMany
    {
        return $this->hasMany(AssetBreakage::class);
    }
}
