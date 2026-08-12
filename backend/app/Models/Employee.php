<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Employee extends Model
{
    use SoftDeletes;

    public const POSITIONS = [
        'GENERAL_MANAGER', 'RESTAURANT_MANAGER', 'CHEF', 'SOUS_CHEF', 'COOK', 'WAITER',
        'BARTENDER', 'CASHIER', 'ACCOUNTANT', 'WAREHOUSE_MANAGER', 'HOSTESS', 'CLEANER', 'OTHER',
    ];

    protected $fillable = [
        'company_id', 'restaurant_id', 'user_id', 'name', 'position', 'phone', 'email',
        'hire_date', 'termination_date', 'salary_type', 'base_salary', 'status',
    ];

    protected $casts = [
        'hire_date' => 'date:Y-m-d',
        'termination_date' => 'date:Y-m-d',
        'base_salary' => 'decimal:2',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function payrolls(): HasMany
    {
        return $this->hasMany(Payroll::class);
    }
}
