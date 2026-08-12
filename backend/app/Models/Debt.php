<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Debt extends Model
{
    protected $fillable = [
        'company_id', 'restaurant_id', 'type', 'counterparty_type', 'counterparty_id',
        'counterparty_name', 'amount', 'paid_amount', 'due_date', 'status', 'description',
        'reference_type', 'reference_id',
    ];

    protected $casts = ['due_date' => 'date:Y-m-d', 'amount' => 'decimal:2', 'paid_amount' => 'decimal:2'];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function refreshStatus(): void
    {
        if ((float) $this->paid_amount >= (float) $this->amount) {
            $this->status = 'PAID';
        } elseif ($this->due_date && $this->due_date->isPast()) {
            $this->status = 'OVERDUE';
        } elseif ($this->due_date && now()->startOfDay()->diffInDays($this->due_date, false) <= 7) {
            $this->status = 'DUE_SOON';
        } else {
            $this->status = 'CURRENT';
        }
    }
}
