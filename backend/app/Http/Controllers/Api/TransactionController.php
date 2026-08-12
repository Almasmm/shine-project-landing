<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class TransactionController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        $query = Transaction::with(['account:id,name,type', 'category:id,name,slug,type', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->when($request->query('account_id'), fn ($q, $a) => $q->where('account_id', $a))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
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
        Gate::authorize('manage-finance');
        $data = $this->validatePayload($request);
        $this->assertRestaurantAccess($request, $data['restaurant_id'] ?? null);

        $transaction = Transaction::create([
            ...$data,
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
        $data = $this->validatePayload($request);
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

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'category_id' => ['nullable', 'integer', 'exists:transaction_categories,id'],
            'type' => ['required', 'in:income,expense'],
            'amount' => ['required', 'numeric', 'min:0.01', 'max:999999999'],
            'date' => ['required', 'date'],
            'payment_method' => ['nullable', 'in:cash,card,bank_transfer,online'],
            'counterparty_name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
        ]);
    }
}
