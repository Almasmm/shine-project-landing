<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Budget extends Model
{
    protected $fillable = ['company_id', 'restaurant_id', 'month', 'revenue', 'cogs', 'payroll', 'marketing', 'operating'];

    protected $casts = [
        'month' => 'date:Y-m-d',
        'revenue' => 'decimal:2',
        'cogs' => 'decimal:2',
        'payroll' => 'decimal:2',
        'marketing' => 'decimal:2',
        'operating' => 'decimal:2',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }
}
