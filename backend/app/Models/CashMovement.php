<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CashMovement extends Model
{
    public const REASONS = ['change', 'collection', 'advance', 'refund', 'other'];

    protected $fillable = ['cash_shift_id', 'type', 'amount', 'reason', 'comment', 'user_id'];

    protected $casts = ['amount' => 'decimal:2'];

    public function shift(): BelongsTo
    {
        return $this->belongsTo(CashShift::class, 'cash_shift_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
