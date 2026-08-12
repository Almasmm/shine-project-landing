<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class EventBooking extends Model
{
    use SoftDeletes;

    public const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL_SENT', 'NEGOTIATION', 'DEPOSIT_PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];
    public const EVENT_TYPES = [
        'BIRTHDAY', 'WEDDING', 'CORPORATE', 'BANQUET', 'BUSINESS_DINNER',
        'PRIVATE_DINNER', 'PRESENTATION', 'ANNIVERSARY', 'OTHER',
    ];

    protected $fillable = [
        'public_id', 'company_id', 'restaurant_id', 'event_space_id', 'customer_id',
        'date', 'start_time', 'end_time', 'duration_hours', 'guests', 'event_type',
        'options', 'comment', 'status', 'estimated_budget', 'agreed_amount', 'deposit', 'final_amount',
        'manager_id', 'help_choose',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d',
        'options' => 'array',
        'help_choose' => 'boolean',
        'estimated_budget' => 'decimal:2',
        'agreed_amount' => 'decimal:2',
        'deposit' => 'decimal:2',
        'final_amount' => 'decimal:2',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function eventSpace(): BelongsTo
    {
        return $this->belongsTo(EventSpace::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(User::class, 'manager_id');
    }

    public function payments()
    {
        return $this->hasMany(EventPayment::class);
    }

    public static function generatePublicId(): string
    {
        $year = now()->format('Y');
        $last = static::withTrashed()->where('public_id', 'like', "EV-{$year}-%")->orderByDesc('id')->first();
        $seq = $last ? ((int) substr($last->public_id, -4)) + 1 : 1;

        return sprintf('EV-%s-%04d', $year, $seq);
    }
}
