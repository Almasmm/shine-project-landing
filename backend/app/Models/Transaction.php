<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Transaction extends Model
{
    use SoftDeletes;

    protected $fillable = [
        'company_id', 'restaurant_id', 'account_id', 'category_id', 'type', 'amount', 'date',
        'payment_method', 'counterparty_type', 'counterparty_id', 'counterparty_name',
        'description', 'reference_type', 'reference_id', 'attachment_path', 'created_by', 'reversal_of_id', 'status', 'paid_date',
    ];

    protected $casts = ['date' => 'date:Y-m-d', 'paid_date' => 'date:Y-m-d', 'amount' => 'decimal:2'];

    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TransactionCategory::class, 'category_id');
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
