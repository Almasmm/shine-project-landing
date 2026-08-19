<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AuditLog;
use App\Models\Debt;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Support\LedgerEvent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class DebtController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        $base = Debt::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'));

        // Refresh statuses lazily (overdue/due soon depend on today's date).
        foreach ((clone $base)->whereNot('status', 'PAID')->get() as $debt) {
            $old = $debt->status;
            $debt->refreshStatus();
            if ($debt->status !== $old) {
                $debt->save();
            }
        }

        $debts = (clone $base)
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('search'), fn ($q, $s) => $q->where('counterparty_name', 'like', "%{$s}%"))
            // Просроченное — наверх. FIELD() есть только в MySQL, а проект
            // работает и на SQLite, поэтому порядок задаем CASE.
            ->orderByRaw("CASE status WHEN 'OVERDUE' THEN 1 WHEN 'DUE_SOON' THEN 2 WHEN 'CURRENT' THEN 3 ELSE 4 END")
            ->orderBy('due_date')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        $summary = [
            'payable_total' => (float) (clone $base)->where('type', 'payable')->whereNot('status', 'PAID')->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v'),
            'receivable_total' => (float) (clone $base)->where('type', 'receivable')->whereNot('status', 'PAID')->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v'),
            'overdue_total' => (float) (clone $base)->where('status', 'OVERDUE')->selectRaw('COALESCE(SUM(amount - paid_amount),0) as v')->value('v'),
        ];

        return response()->json([...$debts->toArray(), 'summary' => $summary]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-finance');

        $data = $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'type' => ['required', 'in:payable,receivable'],
            'counterparty_name' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'due_date' => ['nullable', 'date'],
            'description' => ['nullable', 'string', 'max:1000'],
        ]);

        $debt = new Debt([...$data, 'company_id' => $request->user()->company_id, 'paid_amount' => 0]);
        $debt->refreshStatus();
        $debt->save();

        return response()->json(['data' => $debt], 201);
    }

    /**
     * Register a payment against a debt. Optionally creates the money transaction.
     */
    public function pay(Request $request, Debt $debt): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($debt->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'date' => ['nullable', 'date'],
        ]);

        $remaining = (float) $debt->amount - (float) $debt->paid_amount;
        if ($data['amount'] > $remaining + 0.01) {
            throw ValidationException::withMessages(['amount' => "Остаток по задолженности: {$remaining}."]);
        }

        $account = Account::where('company_id', $debt->company_id)->findOrFail($data['account_id']);

        DB::transaction(function () use ($request, $debt, $account, $data) {
            $isPayable = $debt->type === 'payable';
            $category = TransactionCategory::where('company_id', $debt->company_id)
                ->where('type', $isPayable ? 'expense' : 'income')
                ->where('slug', $isPayable ? 'products' : 'other_income')
                ->first();

            // Оплата поставщику — движение денег, а не расход: продукты уже
            // на складе и станут расходом, когда их выдадут на банкет.
            // Признать их и тут, и там значило бы списать дважды.
            $recognition = $isPayable
                ? LedgerEvent::flags(LedgerEvent::SUPPLIER_PAYMENT)
                : LedgerEvent::flags(LedgerEvent::GENERAL);

            Transaction::create([
                ...$recognition,
                'company_id' => $debt->company_id,
                'restaurant_id' => $debt->restaurant_id,
                'account_id' => $account->id,
                'category_id' => $category?->id,
                'type' => $isPayable ? 'expense' : 'income',
                'amount' => $data['amount'],
                'date' => $data['date'] ?? now()->toDateString(),
                'payment_method' => 'cash',
                'counterparty_name' => $debt->counterparty_name,
                'description' => ($isPayable ? 'Оплата задолженности: ' : 'Поступление по задолженности: ').$debt->counterparty_name,
                'reference_type' => Debt::class,
                'reference_id' => $debt->id,
                'created_by' => $request->user()->id,
            ]);

            $debt->paid_amount = (float) $debt->paid_amount + (float) $data['amount'];
            $debt->refreshStatus();
            $debt->save();
        });

        AuditLog::write('payment', Debt::class, $debt->id, null, ['amount' => $data['amount']]);

        return response()->json(['data' => $debt->fresh('restaurant:id,name')]);
    }
}
