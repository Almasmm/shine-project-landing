<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payroll extends Model
{
    protected $fillable = [
        'company_id', 'restaurant_id', 'employee_id', 'period', 'base_salary', 'bonuses',
        'penalties', 'advances', 'adjustments', 'final_salary', 'status', 'payment_date',
        'account_id', 'note', 'created_by',
    ];

    protected $casts = [
        'period' => 'date:Y-m-d',
        'payment_date' => 'date:Y-m-d',
        'base_salary' => 'decimal:2',
        'bonuses' => 'decimal:2',
        'penalties' => 'decimal:2',
        'advances' => 'decimal:2',
        'adjustments' => 'decimal:2',
        'final_salary' => 'decimal:2',
    ];

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class);
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }

    public function recalculate(): void
    {
        $this->final_salary = (float) $this->base_salary + (float) $this->bonuses
            - (float) $this->penalties - (float) $this->advances + (float) $this->adjustments;
    }
}
