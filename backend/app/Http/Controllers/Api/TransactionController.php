<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Support\Period;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class TransactionController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        // Период применяем только когда его действительно попросили: вызов
        // без параметров по-прежнему отдает всю историю.
        $period = $request->filled('preset') || $request->filled('date_from') || $request->filled('date_to')
            ? Period::fromRequest($request)
            : null;

        $query = Transaction::with(['account:id,name,type', 'category:id,name,slug,type', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            /*
             * База: «Доходы» и «Расходы» показывают начисление — то, из чего
             * складывается прибыль. Движение денег живёт на своей вкладке.
             * Без разделения один банкет попадал бы в список дважды:
             * признанием выручки и платежом клиента.
             */
            ->when($request->query('basis') === 'profit', fn ($q) => $q->affectingProfit())
            ->when($request->query('basis') === 'cash', fn ($q) => $q->affectingCash())
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->when($request->query('account_id'), fn ($q, $a) => $q->where('account_id', $a))
            // Период берем так же, как остальные экраны: тулбар шлет preset,
            // а не даты. Без этого список под показателями «Финансов» жил бы
            // по своему периоду и противоречил цифрам над собой.
            ->when($period, fn ($q, $p) => $q->whereBetween('date', [$p->fromDate(), $p->toDate()]))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('description', 'like', "%{$s}%")
                ->orWhere('counterparty_name', 'like', "%{$s}%")))
            ->orderByDesc('date')->orderByDesc('id');

        $paginated = $query->paginate(min((int) $request->query('per_page', 20), 100));

        $summary = [
            'total_income' => (float) (clone $query)->reorder()->where('type', 'income')->sum('amount'),
            'total_expense' => (float) (clone $query)->reorder()->where('type', 'expense')->sum('amount'),
        ];

        return response()->json([...$paginated->toArray(), 'summary' => $summary]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('view-finance'); // managers may submit; approval is gated below
        $data = $this->validatePayload($request);
        $this->assertRestaurantAccess($request, $data['restaurant_id'] ?? null);

        // Approval workflow: крупный расход администратора одобряет владелец.
        $threshold = (float) (\App\Models\Company::find($request->user()->company_id)?->settings['expense_approval_threshold'] ?? 500000);
        $needsApproval = $data['type'] === 'expense'
            && (float) $data['amount'] >= $threshold
            && ! $request->user()->can('approve-reports');

        $status = $needsApproval ? 'SUBMITTED' : 'PAID';

        // Привязка расхода к банкету или к заказу поставщику (§5.6.8: расходы
        // доставки/закупа живут своей категорией со ссылкой на заказ).
        $eventId = $data['event_booking_id'] ?? null;
        $purchaseId = $data['purchase_order_id'] ?? null;
        unset($data['event_booking_id'], $data['purchase_order_id']);

        $referenceType = $eventId ? \App\Models\EventBooking::class : ($purchaseId ? \App\Models\PurchaseOrder::class : null);

        $transaction = Transaction::create([
            ...$data,
            'status' => $status,
            'paid_date' => $status === 'PAID' ? ($data['paid_date'] ?? $data['date']) : null,
            'reference_type' => $referenceType,
            'reference_id' => $eventId ?? $purchaseId,
            'company_id' => $request->user()->company_id,
            'created_by' => $request->user()->id,
        ]);

        AuditLog::write('created', Transaction::class, $transaction->id, null, $transaction->only(['type', 'amount', 'date', 'description']));

        return response()->json(['data' => $transaction->load(['account', 'category', 'restaurant'])], 201);
    }

    public function update(Request $request, Transaction $transaction): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($transaction->company_id === $request->user()->company_id, 404);
        $data = $this->validatePayload($request, $transaction);
        $this->assertRestaurantAccess($request, $data['restaurant_id'] ?? null);

        $old = $transaction->only(['type', 'amount', 'date', 'description', 'category_id']);
        $transaction->update($data);
        AuditLog::write('updated', Transaction::class, $transaction->id, $old, $transaction->only(['type', 'amount', 'date', 'description', 'category_id']));

        return response()->json(['data' => $transaction->load(['account', 'category', 'restaurant'])]);
    }

    public function destroy(Request $request, Transaction $transaction): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($transaction->company_id === $request->user()->company_id, 404);

        AuditLog::write('deleted', Transaction::class, $transaction->id, $transaction->only(['type', 'amount', 'date', 'description']), null);
        $transaction->delete(); // soft delete: financial records stay traceable

        return response()->json(['message' => 'Операция удалена (сохранена в архиве).']);
    }

    public function categories(Request $request): JsonResponse
    {
        $categories = TransactionCategory::where('company_id', $request->user()->company_id)
            ->orderBy('sort_order')->get();

        return response()->json(['data' => $categories]);
    }

    /**
     * Оплата в сети строго наличная (ответ раздела 17 ТЗ). Прежние способы
     * остаются в схеме и допускаются при правке уже заведенной операции —
     * иначе исторические записи стало бы нельзя редактировать.
     */
    private function validatePayload(Request $request, ?Transaction $current = null): array
    {
        $methods = array_values(array_unique(array_filter(['cash', $current?->payment_method])));

        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'category_id' => ['nullable', 'integer', 'exists:transaction_categories,id'],
            'type' => ['required', 'in:income,expense'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999'],
            'date' => ['required', 'date'],
            'payment_method' => ['nullable', Rule::in($methods)],
            'counterparty_name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'paid_date' => ['nullable', 'date'],
            'event_booking_id' => ['nullable', 'integer', 'exists:event_bookings,id'],
            'purchase_order_id' => ['nullable', 'integer', 'exists:purchase_orders,id'],
        ]);
    }

    /** Approve a submitted expense: it is now recognized in P&L (accrual). */
    public function approve(Request $request, Transaction $transaction): JsonResponse
    {
        Gate::authorize('approve-reports');
        abort_unless($transaction->company_id === $request->user()->company_id, 404);
        abort_unless($transaction->status === 'SUBMITTED', 422, 'Одобрить можно только отправленную операцию.');

        $transaction->update(['status' => 'APPROVED']);
        AuditLog::write('approved', Transaction::class, $transaction->id, ['status' => 'SUBMITTED'], ['status' => 'APPROVED']);

        return response()->json(['data' => $transaction->fresh(['account', 'category', 'restaurant'])]);
    }

    public function reject(Request $request, Transaction $transaction): JsonResponse
    {
        Gate::authorize('approve-reports');
        abort_unless($transaction->company_id === $request->user()->company_id, 404);
        abort_unless(in_array($transaction->status, ['SUBMITTED', 'APPROVED']), 422, 'Операция уже обработана.');

        $old = $transaction->status;
        $transaction->update(['status' => 'REJECTED']);
        AuditLog::write('rejected', Transaction::class, $transaction->id, ['status' => $old], ['status' => 'REJECTED']);

        return response()->json(['data' => $transaction->fresh(['account', 'category', 'restaurant'])]);
    }

    /** Pay an approved expense: only now the money leaves the account (cash flow). */
    public function pay(Request $request, Transaction $transaction): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($transaction->company_id === $request->user()->company_id, 404);
        abort_unless(in_array($transaction->status, ['SUBMITTED', 'APPROVED']), 422, 'Операция уже оплачена или отклонена.');

        $data = $request->validate([
            'paid_date' => ['nullable', 'date'],
            'account_id' => ['nullable', 'integer', 'exists:accounts,id'],
        ]);

        $transaction->update([
            'status' => 'PAID',
            'paid_date' => $data['paid_date'] ?? now()->toDateString(),
            'account_id' => $data['account_id'] ?? $transaction->account_id,
        ]);
        AuditLog::write('paid', Transaction::class, $transaction->id, null, ['paid_date' => (string) $transaction->paid_date]);

        return response()->json(['data' => $transaction->fresh(['account', 'category', 'restaurant'])]);
    }
}
