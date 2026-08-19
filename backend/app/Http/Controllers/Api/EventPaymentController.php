<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AuditLog;
use App\Models\EventBooking;
use App\Models\EventPayment;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class EventPaymentController extends Controller
{
    use ResolvesRestaurantScope;

    /**
     * Три фазы оплаты (§5.3): депозит (держит дату) → закупочный (~половина
     * остатка) → финальный (на событии). Оплата строго наличными
     * (ответ раздела 17 ТЗ), деньги проходят реальной транзакцией по счету.
     *
     * Депозит невозвратный (ст. 338 ГК РК): возврат может провести только
     * владелец, с причиной, и это фиксируется в аудит-логе.
     */
    public function store(Request $request, EventBooking $event, \App\Services\AvailabilityService $availability): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'type' => ['required', 'in:deposit,purchasing,final,refund'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'method' => ['required', 'in:cash'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'date' => ['required', 'date'],
            'reason' => ['required_if:type,refund', 'nullable', 'string', 'max:300'],
        ]);

        $account = Account::where('company_id', $event->company_id)->findOrFail($data['account_id']);

        $this->assertPhaseAllowed($request, $event, $data);

        // Депозит занимает слот — он не должен быть занят другой бронью.
        if ($data['type'] === 'deposit') {
            $startMinute = \App\Services\AvailabilityService::timeToMinutes((string) $event->start_time);
            $durationMinutes = (int) ($event->duration_minutes ?: $event->duration_hours * 60);

            if ($availability->hasConflict(
                $event->restaurant_id,
                $event->event_space_id,
                $event->date->toDateString(),
                $startMinute,
                $startMinute + $durationMinutes,
                $event->id,
            )) {
                throw ValidationException::withMessages([
                    'type' => 'Слот уже занят другим подтвержденным мероприятием — депозит регистрировать нельзя. Предложите клиенту другое время или лист ожидания.',
                ]);
            }
        }

        $payment = DB::transaction(function () use ($request, $event, $account, $data) {
            $isRefund = $data['type'] === 'refund';

            $category = TransactionCategory::firstOrCreate(
                [
                    'company_id' => $event->company_id,
                    'slug' => $isRefund ? 'refunds' : 'event_income',
                    'type' => $isRefund ? 'expense' : 'income',
                ],
                [
                    'name' => $isRefund ? 'Возвраты гостям' : 'Доход от мероприятий',
                    'cash_flow_section' => 'operating',
                    'is_system' => true,
                ]
            );

            // Платёж — движение денег. Выручка признаётся датой мероприятия,
            // поэтому задаток за сентябрьскую свадьбу не попадёт в июньскую
            // прибыль. Разница между признанным и полученным — дебиторка.
            $tx = Transaction::create([
                ...\App\Support\LedgerEvent::flags(
                    $isRefund ? \App\Support\LedgerEvent::CLIENT_REFUND : \App\Support\LedgerEvent::CLIENT_PAYMENT
                ),
                'company_id' => $event->company_id,
                'restaurant_id' => $event->restaurant_id,
                'account_id' => $account->id,
                'category_id' => $category->id,
                'type' => $isRefund ? 'expense' : 'income',
                'status' => 'PAID',
                'amount' => $data['amount'],
                'date' => $data['date'],
                'paid_date' => $data['date'],
                'payment_method' => $data['method'],
                'counterparty_name' => $event->customer?->name,
                'description' => match ($data['type']) {
                    'deposit' => "Депозит по брони {$event->public_id}",
                    'purchasing' => "Закупочный платеж по брони {$event->public_id}",
                    'final' => "Финальный платеж по брони {$event->public_id}",
                    default => "Возврат по брони {$event->public_id}: {$data['reason']}",
                },
                'reference_type' => EventBooking::class,
                'reference_id' => $event->id,
                'created_by' => $request->user()->id,
            ]);

            $payment = $event->payments()->create([
                'company_id' => $event->company_id,
                'type' => $data['type'],
                'amount' => $data['amount'],
                'method' => $data['method'],
                'account_id' => $account->id,
                'date' => $data['date'],
                'transaction_id' => $tx->id,
                'created_by' => $request->user()->id,
            ]);

            // Депозит получен — дата официально занята (§5.2).
            if ($data['type'] === 'deposit') {
                $event->update([
                    'deposit' => (float) ($event->deposit ?? 0) + (float) $data['amount'],
                    'status' => in_array($event->status, EventBooking::LEAD_STATUSES) ? 'CONFIRMED' : $event->status,
                ]);

                $this->attachMandatoryServices($event);
            }

            // Закупочный платеж фиксирует количество гостей: дальше только вверх
            // («ресторан на уменьшение количества гостей не идет», ТЗ, Этап 6).
            if ($data['type'] === 'purchasing' && $event->guests_locked_at === null) {
                $event->update(['guests_locked_at' => now()]);
            }

            // Банкет мог уже состояться — тогда признание надо догнать:
            // сумма счёта могла измениться вместе с платежом.
            app(\App\Services\BanquetCostService::class)
                ->recogniseRevenue($event->fresh(), $request->user()->id);

            return $payment;
        });

        AuditLog::write('event_payment', EventBooking::class, $event->id, null, [
            'type' => $data['type'], 'amount' => $data['amount'], 'method' => $data['method'],
            ...($data['type'] === 'refund' ? ['reason' => $data['reason']] : []),
        ]);

        return response()->json(['data' => $payment->load('account:id,name')], 201);
    }

    /**
     * Обязательные услуги сети добавляются к брони автоматически при
     * подтверждении — сервисный сбор 10 000 ₸ (ТЗ, Этап 7): «добавление
     * обязательной услуги в меню — сервисный сбор — 10к. Смысл — заранее
     * брать деньги с клиента на случай, если будет сломано имущество».
     */
    private function attachMandatoryServices(EventBooking $event): void
    {
        $mandatory = \App\Models\Service::where('company_id', $event->company_id)
            ->where('is_active', true)
            ->where('is_mandatory', true)
            ->where(fn ($q) => $q->whereNull('restaurant_id')->orWhere('restaurant_id', $event->restaurant_id))
            ->get();

        foreach ($mandatory as $service) {
            if ($event->services()->where('service_id', $service->id)->exists()) {
                continue;
            }

            $event->services()->create([
                'service_id' => $service->id,
                'name' => $service->name,
                'type' => $service->type,
                'price' => $service->price,
                'covers_damage' => (bool) $service->covers_damage,
                'quantity' => 1,
            ]);
        }
    }

    /** Какая фаза допустима в каком статусе брони. */
    private function assertPhaseAllowed(Request $request, EventBooking $event, array $data): void
    {
        switch ($data['type']) {
            case 'deposit':
                if (! in_array($event->status, EventBooking::LEAD_STATUSES)) {
                    throw ValidationException::withMessages(['type' => 'Депозит принимается по заявке до подтверждения. Эта бронь уже подтверждена или закрыта.']);
                }
                break;

            case 'purchasing':
            case 'final':
                if (! in_array($event->status, ['CONFIRMED', 'COMPLETED'])) {
                    throw ValidationException::withMessages(['type' => 'Сначала зарегистрируйте депозит — он подтверждает бронь.']);
                }
                break;

            case 'refund':
                if (! $request->user()->can('approve-reports')) {
                    throw ValidationException::withMessages(['type' => 'Депозит невозвратный (ст. 338 ГК РК). Возврат может провести только владелец.']);
                }
                $event->loadMissing('payments');
                $available = $event->paidTotal();
                if ((float) $data['amount'] > $available + 0.01) {
                    throw ValidationException::withMessages(['amount' => "К возврату доступно не более {$available} ₸."]);
                }
                break;
        }
    }

    /**
     * Financial summary of a single event: payments, linked costs, margin.
     */
    public function profitability(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $payments = $event->payments()->with('account:id,name')->orderBy('date')->get();
        $received = (float) $payments->whereIn('type', ['deposit', 'purchasing', 'final'])->sum('amount');
        $refunded = (float) $payments->where('type', 'refund')->sum('amount');

        $expenses = Transaction::with('category:id,name')
            ->where('reference_type', EventBooking::class)
            ->where('reference_id', $event->id)
            ->where('type', 'expense')
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereHas('category', fn ($q) => $q->where('slug', '!=', 'refunds'))
            ->orderBy('date')
            ->get();

        $directCosts = (float) $expenses->sum('amount');
        $invoice = $event->invoiceTotal();
        $revenue = ($invoice > 0 ? $invoice : (float) ($event->final_amount ?? $received)) - $refunded;
        $profit = $revenue - $directCosts;

        $agreed = $invoice > 0 ? $invoice : (float) ($event->final_amount ?? 0);
        $remaining = max($agreed - $received + $refunded, 0);

        return response()->json(['data' => [
            'payments' => $payments,
            'expenses' => $expenses,
            'received' => round($received, 2),
            'refunded' => round($refunded, 2),
            'remaining' => round($remaining, 2),
            'payment_status' => $received - $refunded <= 0
                ? 'UNPAID'
                : ($agreed > 0 && $received - $refunded >= $agreed - 0.01 ? 'PAID' : 'PARTIALLY_PAID'),
            'revenue' => round($revenue, 2),
            'direct_costs' => round($directCosts, 2),
            'gross_profit' => round($profit, 2),
            'margin_percent' => $revenue > 0 ? round($profit / $revenue * 100, 1) : 0,
        ]]);
    }

    /** Ranking of the most profitable completed events. */
    public function ranking(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $events = EventBooking::with(['restaurant:id,name', 'customer:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->where('status', 'COMPLETED')
            ->whereNotNull('final_amount')
            ->orderByDesc('final_amount')
            ->limit(15)
            ->get();

        $costs = Transaction::where('reference_type', EventBooking::class)
            ->whereIn('reference_id', $events->pluck('id'))
            ->where('type', 'expense')
            ->whereHas('category', fn ($q) => $q->where('slug', '!=', 'refunds'))
            ->selectRaw('reference_id, COALESCE(SUM(amount),0) as total')
            ->groupBy('reference_id')
            ->pluck('total', 'reference_id');

        return response()->json(['data' => $events->map(function ($e) use ($costs) {
            $revenue = (float) $e->final_amount;
            $cost = (float) ($costs[$e->id] ?? 0);

            return [
                'id' => $e->id,
                'public_id' => $e->public_id,
                'restaurant' => $e->restaurant?->name,
                'customer' => $e->customer?->name,
                'date' => $e->date?->toDateString(),
                'event_type' => $e->event_type,
                'guests' => $e->guests,
                'revenue' => $revenue,
                'direct_costs' => $cost,
                'gross_profit' => round($revenue - $cost, 2),
                'margin_percent' => $revenue > 0 ? round(($revenue - $cost) / $revenue * 100, 1) : 0,
            ];
        })->sortByDesc('gross_profit')->values()]);
    }
}
