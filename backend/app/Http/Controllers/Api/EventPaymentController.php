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
     * Register a deposit / final payment / refund for an event.
     * Money hits the account through a real ledger transaction.
     */
    public function store(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'type' => ['required', 'in:deposit,final,refund'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'date' => ['required', 'date'],
        ]);

        $account = Account::where('company_id', $event->company_id)->findOrFail($data['account_id']);

        if ($data['type'] === 'refund') {
            $received = (float) $event->payments()->whereIn('type', ['deposit', 'final'])->sum('amount')
                - (float) $event->payments()->where('type', 'refund')->sum('amount');
            if ($data['amount'] > $received + 0.01) {
                throw ValidationException::withMessages(['amount' => "К возврату доступно не более {$received} ₸."]);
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

            $tx = Transaction::create([
                'company_id' => $event->company_id,
                'restaurant_id' => $event->restaurant_id,
                'account_id' => $account->id,
                'category_id' => $category->id,
                'type' => $isRefund ? 'expense' : 'income',
                'status' => 'PAID',
                'amount' => $data['amount'],
                'date' => $data['date'],
                'paid_date' => $data['date'],
                'payment_method' => 'bank_transfer',
                'counterparty_name' => $event->customer?->name,
                'description' => match ($data['type']) {
                    'deposit' => "Депозит по заявке {$event->public_id}",
                    'final' => "Оплата мероприятия {$event->public_id}",
                    default => "Возврат по заявке {$event->public_id}",
                },
                'reference_type' => EventBooking::class,
                'reference_id' => $event->id,
                'created_by' => $request->user()->id,
            ]);

            $payment = $event->payments()->create([
                'company_id' => $event->company_id,
                'type' => $data['type'],
                'amount' => $data['amount'],
                'account_id' => $account->id,
                'date' => $data['date'],
                'transaction_id' => $tx->id,
                'created_by' => $request->user()->id,
            ]);

            // Deposit received moves the pipeline forward automatically.
            if ($data['type'] === 'deposit') {
                $event->update([
                    'deposit' => (float) ($event->deposit ?? 0) + (float) $data['amount'],
                    'status' => in_array($event->status, ['DEPOSIT_PENDING', 'NEGOTIATION', 'PROPOSAL_SENT', 'QUALIFIED', 'CONTACTED', 'NEW'])
                        ? 'CONFIRMED'
                        : $event->status,
                ]);
            }

            return $payment;
        });

        AuditLog::write('event_payment', EventBooking::class, $event->id, null, [
            'type' => $data['type'], 'amount' => $data['amount'],
        ]);

        return response()->json(['data' => $payment->load('account:id,name')], 201);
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
        $received = (float) $payments->whereIn('type', ['deposit', 'final'])->sum('amount');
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
        $revenue = (float) ($event->final_amount ?? $event->agreed_amount ?? $received) - $refunded;
        $profit = $revenue - $directCosts;

        $agreed = (float) ($event->agreed_amount ?? $event->final_amount ?? 0);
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
