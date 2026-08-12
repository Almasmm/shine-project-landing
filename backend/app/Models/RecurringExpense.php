<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RecurringExpense extends Model
{
    protected $fillable = [
        'company_id', 'restaurant_id', 'category_id', 'name', 'amount',
        'frequency', 'day_of_month', 'is_active', 'last_generated',
    ];

    protected $casts = ['amount' => 'decimal:2', 'is_active' => 'boolean', 'last_generated' => 'date:Y-m-d'];

    public function category(): BelongsTo
    {
        return $this->belongsTo(TransactionCategory::class, 'category_id');
    }
}
