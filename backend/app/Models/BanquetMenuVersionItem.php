<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BanquetMenuVersionItem extends Model
{
    protected $fillable = [
        'banquet_menu_version_id', 'menu_item_id', 'plates_per_table',
        'podium_plates', 'provided_by', 'sort_order',
    ];

    public function menuItem(): BelongsTo
    {
        return $this->belongsTo(MenuItem::class);
    }

    public function version(): BelongsTo
    {
        return $this->belongsTo(BanquetMenuVersion::class, 'banquet_menu_version_id');
    }
}
