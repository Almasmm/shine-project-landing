<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Account extends Model
{
    public const TYPES = ['cash_register', 'bank', 'card', 'other'];

    protected $fillable = ['company_id', 'restaurant_id', 'name', 'type', 'currency', 'opening_balance', 'is_active'];

    protected $casts = ['opening_balance' => 'decimal:2', 'is_active' => 'boolean'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    public function balance(): float
    {
        $income = $this->transactions()->where('type', 'income')->sum('amount');
        $expense = $this->transactions()->where('type', 'expense')->sum('amount');

        return (float) $this->opening_balance + (float) $income - (float) $expense;
    }
}
