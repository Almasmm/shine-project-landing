<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class EventSpace extends Model
{
    protected $fillable = [
        'restaurant_id', 'name', 'description', 'capacity', 'minimum_guests',
        'tables_count', 'image', 'is_active',
        // §3 ТЗ: у зала разные границы под поминки (Ас) и под банкет.
        'capacity_memorial', 'capacity_banquet',
        'min_guests_memorial', 'min_guests_banquet',
    ];

    protected $casts = ['is_active' => 'boolean'];

    /**
     * Потолок мест для конкретного типа мероприятия (§3, §4 ТЗ).
     *
     * NULL означает, что зал не работает под этот тип: Караоке-зал Absent
     * закрыт под Ас именно отсутствием вместимости, а не нулём.
     */
    public function capacityFor(?string $eventType): ?int
    {
        $limit = $eventType === 'AS'
            ? $this->capacity_memorial
            : $this->capacity_banquet;

        return $limit === null ? null : (int) $limit;
    }

    /** Нижняя граница для типа мероприятия; 0 — нижней границы нет. */
    public function minGuestsFor(?string $eventType): int
    {
        $min = $eventType === 'AS'
            ? $this->min_guests_memorial
            : $this->min_guests_banquet;

        return (int) ($min ?? 0);
    }

    /** Принимает ли зал такой тип мероприятия вообще. */
    public function accepts(?string $eventType): bool
    {
        return $this->capacityFor($eventType) !== null;
    }

    /**
     * Проверка «зал под это мероприятие»: подходит ли тип, не выше потолка
     * и не ниже минимума. Возвращает [поле, сообщение] или null, если всё
     * в порядке. Одно правило на CRM и на публичную форму — расходиться
     * им нельзя.
     *
     * @return array{0: string, 1: string}|null
     */
    public function guestRuleViolation(int $guests, ?string $eventType): ?array
    {
        $what = $eventType === 'AS' ? 'на поминки (Ас)' : 'на банкет';
        $limit = $this->capacityFor($eventType);

        if ($limit === null) {
            return ['event_space_id', "Зал «{$this->name}» не работает {$what}."];
        }

        if ($guests > $limit) {
            return ['guests', "Вместимость зала «{$this->name}» {$what} — {$limit} гостей."];
        }

        $min = $this->minGuestsFor($eventType);
        if ($min > 0 && $guests < $min) {
            return ['guests', "Зал «{$this->name}» {$what} рассчитан минимум на {$min} гостей."];
        }

        return null;
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(EventBooking::class);
    }
}
