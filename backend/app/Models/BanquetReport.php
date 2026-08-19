<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Отчет банкета (§5.12): выручка, себестоимость, маржа.
 * DRAFT → SUBMITTED → APPROVED; после утверждения редактирование
 * заблокировано, reopen — только владелец с причиной в аудит-лог.
 */
class BanquetReport extends Model
{
    public const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'event_booking_id',
        'revenue_menu', 'revenue_services', 'revenue_extra', 'penalties_total', 'discount_total', 'revenue_total',
        'cogs_plan', 'cogs_actual', 'staff_cost', 'other_direct', 'allocated_fixed',
        'gross_margin', 'net_profit', 'status', 'basis', 'note',
        'submitted_by', 'submitted_at', 'approved_by', 'approved_at', 'created_by',
    ];

    protected $casts = [
        'revenue_menu' => 'decimal:2', 'revenue_extra' => 'decimal:2',
        'discount_total' => 'decimal:2', 'revenue_total' => 'decimal:2',
        'cogs_plan' => 'decimal:2', 'cogs_actual' => 'decimal:2',
        'staff_cost' => 'decimal:2', 'other_direct' => 'decimal:2',
        'allocated_fixed' => 'decimal:2', 'gross_margin' => 'decimal:2',
        'net_profit' => 'decimal:2',
        'submitted_at' => 'datetime', 'approved_at' => 'datetime',
    ];

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function isLocked(): bool
    {
        return $this->status === 'APPROVED';
    }
}
