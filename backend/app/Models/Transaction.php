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
        // Признание: что за событие и какой стороны учета оно касается.
        // Ставится только через App\Support\LedgerEvent::flags().
        'ledger_event', 'affects_pnl', 'affects_cash',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d', 'paid_date' => 'date:Y-m-d', 'amount' => 'decimal:2',
        'affects_pnl' => 'boolean', 'affects_cash' => 'boolean',
    ];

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

    /**
     * Операции, формирующие прибыль (начисление). Расход признаётся в
     * момент потребления ресурса — см. App\Support\LedgerEvent.
     */
    public function scopeAffectingProfit($query)
    {
        return $query->where('affects_pnl', true);
    }

    /** Операции, двигающие деньги (оплата). */
    public function scopeAffectingCash($query)
    {
        return $query->where('affects_cash', true);
    }
}
