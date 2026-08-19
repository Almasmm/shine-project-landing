<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Services\AvailabilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class EventCrmController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $bookings = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone,email', 'manager:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            // Таб-кнопки над списком: три состояния, которыми оперирует
            // администратор, плюс «все».
            ->when($request->query('scope'), fn ($q, $scope) => match ($scope) {
                'upcoming' => $q->where('date', '>=', now()->toDateString())
                    ->whereNotIn('status', EventBooking::TERMINAL_STATUSES),
                'completed' => $q->where('status', 'COMPLETED'),
                'cancelled' => $q->whereIn('status', ['CANCELLED', 'LOST']),
                default => $q,
            })
            ->when($request->query('event_space_id'), fn ($q, $s) => $q->where('event_space_id', $s))
            ->when($request->query('event_type'), fn ($q, $t) => $q->where('event_type', $t))
            ->when($request->query('banquet_menu_id'), fn ($q, $m) => $q->whereHas(
                'menuVersion', fn ($v) => $v->where('banquet_menu_id', $m)
            ))
            // Долг живет отдельной дебиторкой — по ней и фильтруем,
            // чтобы не считать инвойс построчно ради одного условия.
            ->when($request->boolean('has_debt'), fn ($q) => $q->whereHas('receivable'))
            ->when($request->query('manager_id'), fn ($q, $m) => $q->where('manager_id', $m))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('public_id', 'like', "%{$s}%")
                ->orWhereHas('customer', fn ($c) => $c->where('name', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%"))))
            ->orderByDesc('date')->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($bookings);
    }

    public function calendar(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after_or_equal:from'],
        ]);

        $bookings = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereBetween('date', [$data['from'], $data['to']])
            ->whereNotIn('status', ['CANCELLED', 'LOST'])
            ->orderBy('date')->orderBy('start_time')
            ->get();

        return response()->json(['data' => $bookings]);
    }

    public function show(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $event->load(['restaurant:id,name,seats_per_table', 'eventSpace:id,name,capacity,capacity_memorial,capacity_banquet,minimum_guests,tables_count', 'customer', 'manager:id,name', 'payments.account:id,name', 'menuVersion.menu:id,name', 'report']);

        return response()->json(['data' => $this->presentBooking($event)]);
    }

    public function update(Request $request, EventBooking $event, AvailabilityService $availability): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'status' => ['sometimes', 'in:'.implode(',', EventBooking::STATUSES)],
            'cancelled_reason' => ['sometimes', 'nullable', 'string', 'max:300'],
            'event_space_id' => ['sometimes', 'nullable', 'integer', 'exists:event_spaces,id'],
            'date' => ['sometimes', 'date'],
            'start_time' => ['sometimes', 'regex:/^\d{2}:\d{2}$/'],
            'duration_hours' => ['sometimes', 'numeric', 'min:0.5', 'max:12', 'multiple_of:0.5'],
            // Тип события задает потолок зала: Ас и банкет считаются по-разному (§3 ТЗ).
            'event_type' => ['sometimes', 'in:'.implode(',', EventBooking::EVENT_TYPES)],
            'guests' => ['sometimes', 'integer', 'min:1', 'max:2000'],
            'seats' => ['sometimes', 'integer', 'min:1', 'max:2000'],
            'podium_seats' => ['sometimes', 'integer', 'min:0', 'max:20'],
            'price_per_seat' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'banquet_menu_version_id' => ['sometimes', 'nullable', 'integer', 'exists:banquet_menu_versions,id'],
            'discount_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'discount_percent' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:100'],
            'discount_reason' => ['sometimes', 'nullable', 'string', 'max:300'],
            'source' => ['sometimes', 'nullable', 'in:'.implode(',', EventBooking::SOURCES)],
            'related_booking_id' => ['sometimes', 'nullable', 'integer', 'exists:event_bookings,id'],
            'estimated_budget' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'agreed_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'final_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'manager_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'comment' => ['sometimes', 'nullable', 'string', 'max:3000'],
        ]);

        $old = $event->only(['status', 'seats', 'podium_seats', 'price_per_seat', 'discount_amount', 'discount_percent', 'date', 'start_time']);

        $this->assertStatusTransition($event, $data['status'] ?? null);
        $this->applySeatRules($event, $data);
        $this->applyMenuVersion($event, $data);
        $this->applyDiscountRules($request, $event, $data);
        $this->applyRelatedBooking($event, $data);

        if (isset($data['event_space_id']) && $data['event_space_id']) {
            $space = \App\Models\EventSpace::where('restaurant_id', $event->restaurant_id)
                ->find($data['event_space_id']);
            if (! $space) {
                throw ValidationException::withMessages(['event_space_id' => 'Зал не принадлежит этому ресторану.']);
            }

            $guests = (int) ($data['guests'] ?? $event->guests);
            // §3, §4 ТЗ: у зала свои границы на поминки (Ас) и на банкет,
            // а часть залов один из типов не принимает вовсе.
            $eventType = $data['event_type'] ?? $event->event_type;
            if ($violation = $space->guestRuleViolation($guests, $eventType)) {
                throw ValidationException::withMessages([$violation[0] => $violation[1]]);
            }
        }

        unset($data['related_booking_id']);
        $event->fill($data);

        // Время: сетка 30 минут, конец не позже 24:00.
        if (isset($data['start_time']) || isset($data['duration_hours'])) {
            $startMinute = isset($data['start_time'])
                ? AvailabilityService::parseTime($data['start_time'])
                : AvailabilityService::timeToMinutes((string) $event->start_time);
            $durationMinutes = isset($data['duration_hours'])
                ? (int) round((float) $data['duration_hours'] * 60)
                : (int) ($event->duration_minutes ?: $event->duration_hours * 60);

            if ($startMinute === null || ! AvailabilityService::isValidStart($startMinute, $durationMinutes)) {
                throw ValidationException::withMessages(['start_time' => 'Время должно попадать в сетку 30 минут, окончание — не позже 24:00.']);
            }

            $event->start_time = AvailabilityService::minutesToTime($startMinute);
            $event->end_time = AvailabilityService::minutesToTime($startMinute + $durationMinutes);
            $event->duration_minutes = $durationMinutes;
            $event->duration_hours = (int) ceil($durationMinutes / 60);
        }

        // Подтвержденная бронь (перенос даты/времени) не должна создать пересечение.
        if (($data['status'] ?? $event->status) === 'CONFIRMED') {
            $startMinute = AvailabilityService::timeToMinutes((string) $event->start_time);
            $durationMinutes = (int) ($event->duration_minutes ?: $event->duration_hours * 60);

            if ($availability->hasConflict(
                $event->restaurant_id,
                $event->event_space_id,
                $event->date instanceof \Carbon\Carbon ? $event->date->toDateString() : (string) $event->date,
                $startMinute,
                $startMinute + $durationMinutes,
                $event->id,
            )) {
                throw ValidationException::withMessages([
                    'status' => 'Нельзя подтвердить: в этом зале уже есть подтвержденное мероприятие в это время (учтен технический перерыв).',
                ]);
            }
        }

        $event->save();

        if (($data['status'] ?? null) && $data['status'] !== $old['status']) {
            AuditLog::write('status_changed', EventBooking::class, $event->id, ['status' => $old['status']], ['status' => $event->status]);

            match ($event->status) {
                'CANCELLED' => $this->onCancelled($event),
                // §7.2: задаток не возвращается — он доход датой отмены.
                'COMPLETED' => $this->onCompleted($event),
                default => null,
            };
        }

        return response()->json(['data' => $this->presentBooking($event->fresh(['restaurant:id,name', 'eventSpace:id,name', 'customer', 'manager:id,name', 'payments.account:id,name']))]);
    }

    /* ------------------------------------------------------ Правила Stage 1 - */

    /** Депозит держит дату: CONFIRMED вручную не ставится — только платежом (§5.2). */
    private function assertStatusTransition(EventBooking $event, ?string $newStatus): void
    {
        if ($newStatus === null || $newStatus === $event->status) {
            return;
        }

        if (in_array($event->status, EventBooking::TERMINAL_STATUSES)) {
            throw ValidationException::withMessages(['status' => 'Заявка уже закрыта — статус изменить нельзя.']);
        }

        if ($newStatus === 'CONFIRMED') {
            throw ValidationException::withMessages([
                'status' => 'Дата занимается только депозитом: зарегистрируйте платеж «Депозит» — бронь подтвердится автоматически.',
            ]);
        }

        $allowed = match (true) {
            in_array($event->status, EventBooking::LEAD_STATUSES) => [...EventBooking::LEAD_STATUSES, 'LOST', 'CANCELLED'],
            $event->status === 'CONFIRMED' => ['COMPLETED', 'CANCELLED'],
            default => [],
        };

        if (! in_array($newStatus, $allowed)) {
            throw ValidationException::withMessages(['status' => "Переход {$event->status} → {$newStatus} невозможен."]);
        }
    }

    /** После закупочного платежа заявленные места меняются только вверх (§5.4). */
    private function applySeatRules(EventBooking $event, array $data): void
    {
        if (! array_key_exists('seats', $data) && ! array_key_exists('podium_seats', $data)) {
            return;
        }

        if ($event->hasPurchasingPayment()) {
            $newSeats = (int) ($data['seats'] ?? $event->seats ?? $event->guests);
            $newPodium = (int) ($data['podium_seats'] ?? $event->podium_seats);

            if ($newSeats + $newPodium < $event->seatsTotal()) {
                throw ValidationException::withMessages([
                    'seats' => 'Закупочный платеж получен: количество мест можно только увеличивать. Уменьшение заявленных мест не допускается.',
                ]);
            }
        }
    }

    /**
     * Привязка банкетного меню: цена за место снапшотится из версии (§4 Menu).
     * Изменение цен меню позже никогда не тронет эту бронь — она держит
     * свою версию и свой снапшот.
     */
    private function applyMenuVersion(EventBooking $event, array &$data): void
    {
        if (! array_key_exists('banquet_menu_version_id', $data)) {
            return;
        }

        if ($data['banquet_menu_version_id'] === null) {
            return; // отвязали меню — цена остается как есть
        }

        $version = \App\Models\BanquetMenuVersion::with('menu')
            ->find($data['banquet_menu_version_id']);

        if (! $version || $version->menu->company_id !== $event->company_id) {
            throw ValidationException::withMessages(['banquet_menu_version_id' => 'Версия меню не найдена.']);
        }
        if ($version->menu->restaurant_id !== $event->restaurant_id) {
            throw ValidationException::withMessages(['banquet_menu_version_id' => 'Меню принадлежит другому ресторану.']);
        }

        // Смена меню после закупочного платежа — только с ведома: аудит.
        if ($event->banquet_menu_version_id && $event->banquet_menu_version_id !== $version->id && $event->hasPurchasingPayment()) {
            AuditLog::write('menu_changed_after_purchasing', EventBooking::class, $event->id, [
                'banquet_menu_version_id' => $event->banquet_menu_version_id,
            ], ['banquet_menu_version_id' => $version->id]);
        }

        // Снапшот цены, если админ не прислал свою в этом же запросе.
        if (! array_key_exists('price_per_seat', $data)) {
            $data['price_per_seat'] = (float) $version->price_per_seat;
        }
    }

    /** Скидка: причина обязательна, сверх порога — только владелец (§5.10). */
    private function applyDiscountRules(Request $request, EventBooking $event, array &$data): void
    {
        $touchesDiscount = array_key_exists('discount_amount', $data) || array_key_exists('discount_percent', $data);
        if (! $touchesDiscount) {
            return;
        }

        $amount = (float) ($data['discount_amount'] ?? 0);
        $percent = (float) ($data['discount_percent'] ?? 0);

        if ($amount > 0 && $percent > 0) {
            throw ValidationException::withMessages(['discount_amount' => 'Укажите скидку суммой или процентом — не одновременно.']);
        }

        if (($amount > 0 || $percent > 0) && empty($data['discount_reason'] ?? $event->discount_reason)) {
            throw ValidationException::withMessages(['discount_reason' => 'У скидки должна быть причина.']);
        }

        // Порога скидки нет (ответ на Н26): администратор согласовывает размер
        // с владельцем устно, а прибыльность считает калькулятор мероприятия.
        // Автор и причина скидки фиксируются всегда — §13.4 это требует,
        // иначе владелец не увидит, куда уходит маржа.
        $data['discount_by'] = $request->user()->id;
    }

    /** Кудалык днем + свадьба вечером: связанные брони одного клиента (§5.1). */
    private function applyRelatedBooking(EventBooking $event, array &$data): void
    {
        if (empty($data['related_booking_id'])) {
            return;
        }

        $other = EventBooking::where('company_id', $event->company_id)->find($data['related_booking_id']);
        if (! $other || $other->id === $event->id) {
            throw ValidationException::withMessages(['related_booking_id' => 'Связанная бронь не найдена.']);
        }

        $groupId = $other->related_group_id ?? \Illuminate\Support\Str::uuid()->toString();
        $other->update(['related_group_id' => $groupId]);
        $data['related_group_id'] = $groupId;
    }

    /** Отмена: депозит удержан (доход), ждущие клиенты — в уведомление (§5.2, §5.11). */
    private function onCancelled(EventBooking $event): void
    {
        // Дата отмены фиксируется один раз и больше не двигается: доход от
        // удержанного задатка привязан к ней, а закрытая отчётность не
        // должна меняться от того, что кто-то дописал комментарий к броне.
        if ($event->cancelled_at === null) {
            $event->forceFill(['cancelled_at' => now()])->save();
        }

        // §7.2 ТЗ: задаток не возвращается ни при каких обстоятельствах.
        // Мероприятия не было, поэтому доход признаётся датой отмены —
        // привязывать его к дате, которой не случилось, нельзя.
        app(\App\Services\BanquetCostService::class)
            ->recogniseRevenue($event->fresh(), request()->user()?->id);

        $waiting = \App\Models\WaitlistEntry::with('customer:id,name,phone')
            ->where('restaurant_id', $event->restaurant_id)
            ->whereDate('date', $event->date)
            ->where('status', 'WAITING')
            ->when($event->event_space_id, fn ($q) => $q->where(fn ($qq) => $qq
                ->whereNull('event_space_id')->orWhere('event_space_id', $event->event_space_id)))
            ->get();

        if ($waiting->isEmpty()) {
            return;
        }

        $names = $waiting->map(fn ($w) => trim(($w->customer?->name ?? '—').' '.($w->customer?->phone ?? '')))->implode(', ');

        \App\Models\AppNotification::create([
            'company_id' => $event->company_id,
            'type' => 'waitlist',
            'title' => 'Дата освободилась — есть лист ожидания',
            'message' => "Бронь {$event->public_id} отменена ({$event->date->format('d.m.Y')}). Ожидают: {$names}.",
            'entity_type' => EventBooking::class,
            'entity_id' => $event->id,
        ]);

        \App\Models\WaitlistEntry::whereIn('id', $waiting->pluck('id'))->update(['status' => 'NOTIFIED']);
    }

    /** Событие проведено: незакрытый остаток становится дебиторкой клиента (§5.3). */
    private function onCompleted(EventBooking $event): void
    {
        $event->loadMissing('payments');

        // §11 ТЗ: оплата персонала — расход этого банкета, а не того месяца,
        // в котором администратор проведёт ведомость.
        $costs = app(\App\Services\BanquetCostService::class);
        $costs->recogniseStaffAccrual($event, request()->user()?->id);
        // Услуга оказана — счёт клиента становится выручкой этой датой.
        $costs->recogniseRevenue($event, request()->user()?->id);

        if ($event->final_amount === null && $event->invoiceTotal() > 0) {
            $event->update(['final_amount' => $event->invoiceTotal()]);
        }

        $balance = $event->balance();
        if ($balance <= 0) {
            return;
        }

        \App\Models\Debt::firstOrCreate(
            [
                'reference_type' => EventBooking::class,
                'reference_id' => $event->id,
                'type' => 'receivable',
            ],
            [
                'company_id' => $event->company_id,
                'restaurant_id' => $event->restaurant_id,
                'counterparty_type' => \App\Models\Customer::class,
                'counterparty_id' => $event->customer_id,
                'counterparty_name' => $event->customer?->name ?? 'Клиент',
                'amount' => $balance,
                'paid_amount' => 0,
                'due_date' => now()->addDays(7)->toDateString(),
                'status' => 'CURRENT',
                'description' => "Остаток по мероприятию {$event->public_id}",
            ]
        );
    }

    /** Расчет инвойса отдаем вместе с бронью — фронтенд ничего не пересчитывает. */
    private function presentBooking(EventBooking $event): array
    {
        $event->loadMissing(['payments', 'services']);

        // Связанные брони одного клиента (§5.1): кудалык днем + свадьба вечером.
        $related = $event->related_group_id
            ? EventBooking::with('eventSpace:id,name')
                ->where('related_group_id', $event->related_group_id)
                ->where('id', '!=', $event->id)
                ->orderBy('date')->orderBy('start_time')
                ->get()
                ->map(fn (EventBooking $b) => [
                    'id' => $b->id,
                    'public_id' => $b->public_id,
                    'date' => $b->date->toDateString(),
                    'start_time' => $b->start_time,
                    'hall' => $b->eventSpace?->name,
                    'event_type' => $b->event_type,
                    'status' => $b->status,
                ])->values()
            : collect();

        return [
            ...$event->toArray(),
            'seats_total' => $event->seatsTotal(),
            'base_amount' => $event->baseAmount(),
            'discount_value' => $event->discountValue(),
            'services_total' => $event->servicesTotal(),
            'service_lines' => $event->services->map(fn ($s) => [
                'id' => $s->id,
                'name' => $s->name,
                'type' => $s->type,
                'price' => (float) $s->price,
                'quantity' => (int) $s->quantity,
                'total' => $s->totalFor($event),
                // Подарок: клиент не платит, но продукты и повар — расход ресторана.
                'is_gift' => (bool) $s->is_gift,
                'gift_cost' => (float) $s->gift_cost,
                'covers_damage' => (bool) $s->covers_damage,
            ])->values(),
            'invoice_total' => $event->invoiceTotal(),
            'paid_total' => $event->paidTotal(),
            'balance' => $event->balance(),
            // Контроль оплат и риска убытка (новое ТЗ).
            'purchase_done_at' => $event->purchase_done_at?->toDateString(),
            'cash_on_hand' => $event->cashOnHand(),
            'admin_fault' => (bool) $event->admin_fault,
            'admin_fault_note' => $event->admin_fault_note,
            'admin_fault_loss' => (float) $event->admin_fault_loss,
            'damage_cover' => $event->damageCoverAmount(),
            'related_bookings' => $related,
        ];
    }
}
