<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Company;
use App\Models\EventBooking;
use App\Models\EventPayment;
use App\Services\PaymentControlService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Панель задатков, предоплат и сумм банкетов (новое ТЗ).
 *
 * Три вещи, которые администратор забывает и которые здесь видны сразу:
 *  1. взять задаток — без него дата не занята;
 *  2. взять предоплату на закуп (50%) — красным за 2 недели до банкета;
 *  3. отдать полученные наличные владельцу.
 *
 * Плюс блок риска: закуп сделан, а 50% не собрано — это тот самый «косяк
 * администратора», из которого получается убыток ресторана.
 */
class PaymentControlController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly PaymentControlService $control)
    {
    }

    /** Строки панели: ближайшие и незакрытые банкеты. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $data = $request->validate([
            'horizon_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'severity' => ['nullable', 'in:critical,warning,ok,idle'],
            'restaurant_id' => ['nullable', 'integer'],
        ]);

        $horizon = (int) ($data['horizon_days'] ?? 90);

        $bookings = EventBooking::with([
            'restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone',
            'manager:id,name', 'payments', 'services',
        ])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($data['restaurant_id'] ?? null, fn ($q, $rid) => $q->where('restaurant_id', $rid))
            // Показ только по договоренностям и подтвержденным броням: клиент,
            // который просто приезжал смотреть зал, — это работа CRM, не денег.
            ->whereIn('status', ['CONFIRMED', 'AGREED', 'COMPLETED'])
            ->where(function ($q) use ($horizon) {
                // Будущие банкеты горизонта + все прошедшие с открытым остатком.
                $q->whereBetween('date', [now()->subDays(120)->toDateString(), now()->addDays($horizon)->toDateString()]);
            })
            ->orderBy('date')
            ->get();

        $company = Company::find($request->user()->company_id);
        $rows = $this->control->rows($bookings, $company);

        // Закрытые полностью и уже прошедшие банкеты панель не засоряют.
        $rows = $rows->reject(fn ($r) => $r['days_left'] < 0 && $r['balance'] <= 0.01 && $r['cash_on_hand'] <= 0.01)->values();

        if ($severity = ($data['severity'] ?? null)) {
            $rows = $rows->where('severity', $severity)->values();
        }

        // Порядок работы администратора: сначала срочное, внутри срочного —
        // ближайшие банкеты, и только потом прошедшие (это уже дебиторка).
        $rank = ['critical' => 0, 'warning' => 1, 'ok' => 2, 'idle' => 3];
        $rows = $rows->sortBy(fn ($r) => sprintf(
            '%d-%d-%05d',
            $rank[$r['severity']] ?? 9,
            $r['days_left'] < 0 ? 1 : 0,          // будущие раньше прошедших
            min(abs($r['days_left']), 99999),     // и внутри — ближайшие
        ))->values();

        return response()->json([
            'data' => $rows,
            'settings' => $this->control->settings($company),
            'totals' => [
                'critical' => $rows->where('severity', 'critical')->count(),
                'warning' => $rows->where('severity', 'warning')->count(),
                'at_risk' => $rows->where('at_risk', true)->count(),
                'balance_total' => round($rows->sum('balance'), 2),
                'prepayment_gap_total' => round($rows->sum('prepayment_gap'), 2),
                'cash_on_hand_total' => round($rows->sum('cash_on_hand'), 2),
            ],
        ]);
    }

    /**
     * Наличные, полученные администратором, но не переданные владельцу.
     * Отдельный список — чтобы деньги не «жили» в кармане до отчета.
     */
    public function cashOnHand(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        $payments = EventPayment::with(['booking.restaurant:id,name', 'booking.customer:id,name', 'account:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where('method', 'cash')
            ->whereIn('type', ['deposit', 'purchasing', 'final'])
            ->whereNull('handed_over_at')
            ->whereHas('booking', fn ($q) => $q->whereIn('restaurant_id', $ids))
            ->orderBy('date')
            ->get()
            ->map(fn (EventPayment $p) => [
                'id' => $p->id,
                'date' => $p->date?->toDateString(),
                'type' => $p->type,
                'amount' => (float) $p->amount,
                'days_held' => $p->date ? (int) $p->date->startOfDay()->diffInDays(now()->startOfDay()) : 0,
                'booking_id' => $p->event_booking_id,
                'public_id' => $p->booking?->public_id,
                'restaurant' => $p->booking?->restaurant?->name,
                'customer' => $p->booking?->customer?->name,
                'account' => $p->account?->name,
            ]);

        return response()->json([
            'data' => $payments,
            'total' => round($payments->sum('amount'), 2),
        ]);
    }

    /** Отметить, что наличные переданы владельцу. */
    public function handOver(Request $request): JsonResponse
    {
        Gate::authorize('manage-finance');

        $data = $request->validate([
            'payment_ids' => ['required', 'array', 'min:1'],
            'payment_ids.*' => ['integer'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        $ids = $this->restaurantScope($request);

        $payments = EventPayment::where('company_id', $request->user()->company_id)
            ->whereIn('id', $data['payment_ids'])
            ->whereNull('handed_over_at')
            ->whereHas('booking', fn ($q) => $q->whereIn('restaurant_id', $ids))
            ->get();

        abort_if($payments->isEmpty(), 422, 'Нечего передавать: платежи уже отмечены или недоступны.');

        DB::transaction(function () use ($payments, $request, $data) {
            foreach ($payments as $payment) {
                $payment->update([
                    'handed_over_at' => now(),
                    'handed_over_by' => $request->user()->id,
                    'handed_over_note' => $data['note'] ?? null,
                ]);
            }

            AuditLog::write('cash_handover', EventPayment::class, null, null, [
                'payment_ids' => $payments->pluck('id')->all(),
                'total' => round((float) $payments->sum('amount'), 2),
                'note' => $data['note'] ?? null,
            ]);
        });

        return response()->json([
            'data' => ['count' => $payments->count(), 'total' => round((float) $payments->sum('amount'), 2)],
        ]);
    }

    /**
     * Отметить закуп по банкету как выполненный: с этого дня расходы
     * невозвратны, и брошенная клиентом бронь становится убытком.
     */
    public function markPurchaseDone(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate(['date' => ['nullable', 'date']]);
        $event->update(['purchase_done_at' => $data['date'] ?? now()->toDateString()]);

        AuditLog::write('purchase_done', EventBooking::class, $event->id, null, [
            'purchase_done_at' => $event->purchase_done_at?->toDateString(),
        ]);

        return response()->json(['data' => $event->fresh()]);
    }

    /**
     * Зафиксировать убыток по вине администратора (ТЗ, Этап 3): закуп и
     * подготовка сделаны без 50% предоплаты, клиент пропал. Ставит владелец —
     * это его оценка, и она попадает в отчетность и в аудит-лог.
     */
    public function markAdminFault(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('approve-reports');
        abort_unless($event->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'admin_fault' => ['required', 'boolean'],
            'note' => ['required_if:admin_fault,true', 'nullable', 'string', 'max:500'],
            'loss' => ['nullable', 'numeric', 'min:0'],
            'admin_user_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $before = $event->only(['admin_fault', 'admin_fault_note', 'admin_fault_loss']);

        $event->update([
            'admin_fault' => $data['admin_fault'],
            'admin_fault_note' => $data['admin_fault'] ? $data['note'] : null,
            'admin_fault_loss' => $data['admin_fault'] ? ($data['loss'] ?? 0) : 0,
            'admin_fault_user_id' => $data['admin_fault'] ? ($data['admin_user_id'] ?? $event->manager_id) : null,
        ]);

        AuditLog::write('admin_fault', EventBooking::class, $event->id, $before, $event->only([
            'admin_fault', 'admin_fault_note', 'admin_fault_loss', 'admin_fault_user_id',
        ]));

        return response()->json(['data' => $event->fresh()]);
    }

    /**
     * Сводка убытков по вине администратора за период — блок для владельца
     * («Это все детально должно отображаться в панеле»).
     */
    public function faultReport(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = \App\Support\Period::fromRequest($request);

        $bookings = EventBooking::with(['restaurant:id,name', 'customer:id,name', 'manager:id,name', 'payments', 'services'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->where('admin_fault', true)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->orderByDesc('date')
            ->get();

        $rows = $bookings->map(fn (EventBooking $b) => [
            'id' => $b->id,
            'public_id' => $b->public_id,
            'date' => $b->date?->toDateString(),
            'restaurant' => $b->restaurant?->name,
            'customer' => $b->customer?->name,
            'manager' => $b->manager?->name,
            'status' => $b->status,
            'invoice_total' => $b->invoiceTotal(),
            'paid_total' => $b->paidTotal(),
            'loss' => (float) $b->admin_fault_loss,
            'note' => $b->admin_fault_note,
            'purchase_done_at' => $b->purchase_done_at?->toDateString(),
        ]);

        return response()->json([
            'data' => $rows,
            'totals' => [
                'cases' => $rows->count(),
                'loss_total' => round($rows->sum('loss'), 2),
                'kept_deposits' => round($bookings->sum(fn (EventBooking $b) => $b->paidByPhase('deposit')), 2),
            ],
        ]);
    }
}
