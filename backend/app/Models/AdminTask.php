<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Поручение владельца администратору ресторана (новое ТЗ):
 * «Нужно сделать такой панель для администратора, где ставятся задачи
 * от хозяина ресторана».
 *
 * Владелец ставит и закрывает, администратор ведет по своему ресторану.
 */
class AdminTask extends Model
{
    public const STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'];

    public const PRIORITIES = ['LOW', 'NORMAL', 'HIGH'];

    protected $fillable = [
        'company_id', 'restaurant_id', 'event_booking_id', 'title', 'description',
        'priority', 'status', 'due_date', 'assigned_to', 'created_by',
        'result_note', 'completed_at',
    ];

    protected $casts = [
        'due_date' => 'date:Y-m-d',
        'completed_at' => 'datetime',
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(EventBooking::class, 'event_booking_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isOpen(): bool
    {
        return in_array($this->status, ['OPEN', 'IN_PROGRESS'], true);
    }

    /** Просрочена: срок прошел, а задача не закрыта. */
    public function isOverdue(): bool
    {
        return $this->isOpen() && $this->due_date !== null && $this->due_date->isBefore(now()->startOfDay());
    }
}
