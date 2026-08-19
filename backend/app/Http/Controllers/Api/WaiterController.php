<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Waiter;
use App\Models\WaiterShift;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Ростер официантов + KPI на одной странице (§5.8): явка, банкеты,
 * серии подряд, черный список. Неявки — главная боль оператора,
 * поэтому KPI строится вокруг них.
 */
class WaiterController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);

        $waiters = Waiter::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('name', 'like', "%{$s}%")->orWhere('phone', 'like', "%{$s}%")))
            ->orderBy('name')
            ->get();

        // KPI одним агрегатом, без N+1.
        $stats = WaiterShift::whereIn('waiter_id', $waiters->pluck('id'))
            ->selectRaw('waiter_id,
                SUM(attendance = "SHOWED") as showed,
                SUM(attendance = "NO_SHOW") as no_shows,
                SUM(CASE WHEN attendance = "SHOWED" THEN payment ELSE 0 END) as earned')
            ->groupBy('waiter_id')
            ->get()->keyBy('waiter_id');

        // Серия подряд: последние смены каждого официанта (одним запросом).
        $recent = WaiterShift::join('event_bookings', 'event_bookings.id', '=', 'waiter_shifts.event_booking_id')
            ->whereIn('waiter_id', $waiters->pluck('id'))
            ->whereIn('attendance', ['SHOWED', 'NO_SHOW'])
            ->orderByDesc('event_bookings.date')
            ->get(['waiter_shifts.waiter_id', 'waiter_shifts.attendance'])
            ->groupBy('waiter_id');

        $data = $waiters->map(function (Waiter $w) use ($stats, $recent) {
            $s = $stats[$w->id] ?? null;
            $showed = (int) ($s->showed ?? 0);
            $noShows = (int) ($s->no_shows ?? 0);

            $streak = 0;
            foreach ($recent[$w->id] ?? [] as $shift) {
                if ($shift->attendance !== 'SHOWED') {
                    break;
                }
                $streak++;
            }

            return [
                ...$w->toArray(),
                'kpi' => [
                    'banquets_worked' => $showed,
                    'no_shows' => $noShows,
                    'attendance_rate' => $showed + $noShows > 0 ? round($showed / ($showed + $noShows) * 100, 1) : null,
                    'streak' => $streak,
                    'earned' => round((float) ($s->earned ?? 0), 2),
                ],
            ];
        });

        return response()->json(['data' => $data]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-events');
        $data = $this->validatePayload($request);
        if (! empty($data['restaurant_id'])) {
            $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        }

        $waiter = Waiter::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $waiter], 201);
    }

    public function update(Request $request, Waiter $waiter): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($waiter->company_id === $request->user()->company_id, 404);

        $data = $this->validatePayload($request);

        // Черный список — заметное решение: фиксируем в аудит-логе.
        if (($data['status'] ?? null) === 'BLACKLISTED' && $waiter->status !== 'BLACKLISTED') {
            AuditLog::write('blacklisted', Waiter::class, $waiter->id, ['status' => $waiter->status], ['status' => 'BLACKLISTED']);
        }

        $waiter->update($data);

        return response()->json(['data' => $waiter->fresh()]);
    }

    /* ------------------------------------------------- Смены на банкете ----- */

    public function shifts(Request $request, \App\Models\EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $shifts = $event->load('restaurant')->shifts()->with('waiter:id,name,phone,status')->orderBy('id')->get();

        return response()->json(['data' => [
            'shifts' => $shifts,
            'tables_total' => $event->tablesCount(),
            'tables_assigned' => (int) $shifts->sum('tables_assigned'),
            'podium_covered' => $shifts->contains('serves_podium', true),
            'staff_total' => round((float) $shifts->sum(fn ($s) => $s->computePayment()), 2),
        ]]);
    }

    public function assign(Request $request, \App\Models\EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'waiter_id' => ['required', 'integer', 'exists:waiters,id'],
            'tables_assigned' => ['nullable', 'integer', 'min:1', 'max:10'],
            'serves_podium' => ['nullable', 'boolean'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        $waiter = Waiter::where('company_id', $event->company_id)->findOrFail($data['waiter_id']);

        if ($waiter->isBlacklisted()) {
            throw ValidationException::withMessages(['waiter_id' => "«{$waiter->name}» в черном списке — назначение запрещено."]);
        }

        // Подиум обслуживает один из официантов (§5.8) — второго не назначаем.
        if (($data['serves_podium'] ?? false) && $event->shifts()->where('serves_podium', true)->exists()) {
            throw ValidationException::withMessages(['serves_podium' => 'Подиум уже закреплен за другим официантом.']);
        }

        $shift = $event->shifts()->create([
            'company_id' => $event->company_id,
            'waiter_id' => $waiter->id,
            'tables_assigned' => $data['tables_assigned'] ?? 1,
            'serves_podium' => (bool) ($data['serves_podium'] ?? false),
            'attendance' => 'PLANNED',
            'rate_per_table' => $waiter->rate_per_table,   // снапшот
            'podium_pay' => $waiter->podium_rate,          // снапшот
            'note' => $data['note'] ?? null,
        ]);
        $shift->update(['payment' => $shift->computePayment()]);
        $this->syncAccrual($event, $request);

        return response()->json(['data' => $shift->load('waiter:id,name,phone,status')], 201);
    }

    public function updateShift(Request $request, WaiterShift $shift): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($shift->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $shift->booking->restaurant_id);

        if ($shift->isPaid()) {
            throw ValidationException::withMessages(['shift' => 'Смена уже выплачена — изменения невозможны.']);
        }

        $data = $request->validate([
            'attendance' => ['sometimes', 'in:'.implode(',', WaiterShift::ATTENDANCE)],
            'tables_assigned' => ['sometimes', 'integer', 'min:1', 'max:10'],
            'serves_podium' => ['sometimes', 'boolean'],
            'bonus' => ['sometimes', 'numeric', 'min:0'],
            'penalty' => ['sometimes', 'numeric', 'min:0'],
            'note' => ['sometimes', 'nullable', 'string', 'max:300'],
        ]);

        $old = $shift->only(['attendance', 'bonus', 'penalty']);
        $shift->fill($data);
        $shift->payment = $shift->computePayment();
        $shift->save();

        if (($data['attendance'] ?? null) === 'NO_SHOW' && $old['attendance'] !== 'NO_SHOW') {
            AuditLog::write('no_show', WaiterShift::class, $shift->id, null, [
                'waiter' => $shift->waiter?->name, 'booking' => $shift->booking?->public_id,
            ]);
        }

        $this->syncAccrual($shift->booking, $request);

        return response()->json(['data' => $shift->fresh('waiter:id,name,phone,status')]);
    }

    public function removeShift(Request $request, WaiterShift $shift): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($shift->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $shift->booking->restaurant_id);

        if ($shift->isPaid()) {
            throw ValidationException::withMessages(['shift' => 'Смена уже выплачена — удаление невозможно.']);
        }

        $booking = $shift->booking;
        $shift->delete();
        $this->syncAccrual($booking, $request);

        return response()->json(['message' => 'Назначение снято.']);
    }

    /**
     * Смены правятся после банкета: кто-то не вышел, кому-то начислили
     * бонус. Начисление пересчитывается разницей, поэтому расход банкета
     * не отстаёт от факта и не удваивается.
     */
    private function syncAccrual(?\App\Models\EventBooking $event, Request $request): void
    {
        if (! $event) {
            return;
        }

        app(\App\Services\BanquetCostService::class)
            ->recogniseStaffAccrual($event->fresh(), $request->user()?->id);
    }

    /* ------------------------------------------- Ведомость выплат за месяц -- */

    public function payouts(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);

        $data = $request->validate(['month' => ['required', 'date_format:Y-m']]);
        [$from, $to] = [$data['month'].'-01', date('Y-m-t', strtotime($data['month'].'-01'))];

        $rows = WaiterShift::join('event_bookings', 'event_bookings.id', '=', 'waiter_shifts.event_booking_id')
            ->join('waiters', 'waiters.id', '=', 'waiter_shifts.waiter_id')
            ->where('waiter_shifts.company_id', $request->user()->company_id)
            ->whereIn('event_bookings.restaurant_id', $ids)
            ->whereBetween('event_bookings.date', [$from, $to])
            ->where('waiter_shifts.attendance', 'SHOWED')
            ->selectRaw('waiter_shifts.waiter_id, waiters.name, waiters.phone,
                COUNT(*) as shifts,
                SUM(waiter_shifts.tables_assigned) as tables,
                SUM(waiter_shifts.bonus) as bonus,
                SUM(waiter_shifts.penalty) as penalty,
                SUM(waiter_shifts.payment) as total,
                SUM(CASE WHEN waiter_shifts.paid_at IS NULL THEN waiter_shifts.payment ELSE 0 END) as unpaid')
            ->groupBy('waiter_shifts.waiter_id', 'waiters.name', 'waiters.phone')
            ->orderBy('waiters.name')
            ->get();

        return response()->json(['data' => [
            'rows' => $rows,
            'totals' => [
                'waiters' => $rows->count(),
                'total' => round((float) $rows->sum('total'), 2),
                'unpaid' => round((float) $rows->sum('unpaid'), 2),
            ],
        ]]);
    }

    /** Выплата официанту за месяц: одна расходная транзакция + пометка смен. */
    public function pay(Request $request): JsonResponse
    {
        Gate::authorize('manage-payroll');

        $data = $request->validate([
            'waiter_id' => ['required', 'integer', 'exists:waiters,id'],
            'month' => ['required', 'date_format:Y-m'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
        ]);

        $waiter = Waiter::where('company_id', $request->user()->company_id)->findOrFail($data['waiter_id']);
        $account = \App\Models\Account::where('company_id', $waiter->company_id)->findOrFail($data['account_id']);
        [$from, $to] = [$data['month'].'-01', date('Y-m-t', strtotime($data['month'].'-01'))];

        $result = DB::transaction(function () use ($request, $waiter, $account, $from, $to, $data) {
            $shifts = WaiterShift::whereHas('booking', fn ($q) => $q->whereBetween('date', [$from, $to]))
                ->where('waiter_id', $waiter->id)
                ->where('attendance', 'SHOWED')
                ->whereNull('paid_at')
                ->lockForUpdate()
                ->get();

            $amount = round((float) $shifts->sum('payment'), 2);
            if ($amount <= 0) {
                throw ValidationException::withMessages(['month' => 'Невыплаченных смен за этот месяц нет.']);
            }

            $ids = $this->restaurantScope($request);
            $restaurantId = $shifts->first()?->booking?->restaurant_id;
            abort_unless($restaurantId === null || in_array($restaurantId, $ids), 403);

            // Деньги не уходят раньше, чем признан расход: банкет мог не пройти
            // через переход статуса. Начисление идемпотентно.
            $costs = app(\App\Services\BanquetCostService::class);
            foreach ($shifts->pluck('booking')->filter()->unique('id') as $booking) {
                $costs->recogniseStaffAccrual($booking, $request->user()->id);
            }

            $category = \App\Models\TransactionCategory::firstOrCreate(
                ['company_id' => $waiter->company_id, 'slug' => 'waiters', 'type' => 'expense'],
                ['name' => 'Официанты (банкетные)', 'cash_flow_section' => 'operating', 'is_system' => true]
            );

            // Выплата — движение денег. Расход уже признан начислением на
            // дату банкета, признавать его второй раз нельзя.
            $tx = \App\Models\Transaction::create([
                ...\App\Support\LedgerEvent::flags(\App\Support\LedgerEvent::STAFF_PAYOUT),
                'company_id' => $waiter->company_id,
                'restaurant_id' => $restaurantId,
                'account_id' => $account->id,
                'category_id' => $category->id,
                'type' => 'expense',
                'status' => 'PAID',
                'amount' => $amount,
                'date' => now()->toDateString(),
                'paid_date' => now()->toDateString(),
                'payment_method' => 'cash',
                'counterparty_name' => $waiter->name,
                'description' => "Выплата официанту {$waiter->name} за {$data['month']} ({$shifts->count()} смен)",
                'created_by' => $request->user()->id,
            ]);

            WaiterShift::whereIn('id', $shifts->pluck('id'))
                ->update(['paid_at' => now(), 'transaction_id' => $tx->id]);

            AuditLog::write('waiter_paid', Waiter::class, $waiter->id, null, [
                'month' => $data['month'], 'amount' => $amount, 'shifts' => $shifts->count(),
            ]);

            return ['amount' => $amount, 'shifts' => $shifts->count(), 'transaction_id' => $tx->id];
        });

        return response()->json(['data' => $result], 201);
    }

    /* -------------------------------------------------- Ставки поваров ------ */

    public function cookRates(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');

        $rates = \App\Models\CookRate::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->orderByDesc('valid_from')
            ->get();

        return response()->json(['data' => $rates]);
    }

    public function storeCookRate(Request $request): JsonResponse
    {
        Gate::authorize('manage-payroll');

        $data = $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'rate_per_guest' => ['required', 'numeric', 'min:0'],
            'valid_from' => ['required', 'date'],
        ]);
        if (! empty($data['restaurant_id'])) {
            $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        }

        $rate = \App\Models\CookRate::create([
            ...$data,
            'company_id' => $request->user()->company_id,
            'created_by' => $request->user()->id,
        ]);

        AuditLog::write('cook_rate_changed', \App\Models\CookRate::class, $rate->id, null, [
            'rate' => $data['rate_per_guest'], 'from' => $data['valid_from'],
        ]);

        return response()->json(['data' => $rate], 201);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'max:40'],
            'status' => ['nullable', 'in:'.implode(',', Waiter::STATUSES)],
            'rate_per_table' => ['nullable', 'numeric', 'min:0'],
            'podium_rate' => ['nullable', 'numeric', 'min:0'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);
    }
}
