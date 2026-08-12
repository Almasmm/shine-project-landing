<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class AccountController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $companyId = $request->user()->company_id;

        $accounts = Account::with('restaurant:id,name')
            ->where('company_id', $companyId)
            ->orderBy('name')
            ->get();

        $flows = Transaction::whereIn('account_id', $accounts->pluck('id'))
            ->selectRaw("account_id, SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as income, SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as expense")
            ->groupBy('account_id')->get()->keyBy('account_id');

        return response()->json(['data' => $accounts->map(fn ($a) => [
            'id' => $a->id,
            'name' => $a->name,
            'type' => $a->type,
            'currency' => $a->currency,
            'restaurant' => $a->restaurant,
            'is_active' => $a->is_active,
            'opening_balance' => (float) $a->opening_balance,
            'balance' => round((float) $a->opening_balance
                + (float) ($flows[$a->id]->income ?? 0)
                - (float) ($flows[$a->id]->expense ?? 0), 2),
        ])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-finance');
        $data = $this->validatePayload($request);

        $account = Account::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $account], 201);
    }

    public function update(Request $request, Account $account): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($account->company_id === $request->user()->company_id, 404);

        $account->update($this->validatePayload($request));

        return response()->json(['data' => $account]);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'type' => ['required', 'in:cash_register,bank,card,other'],
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'currency' => ['nullable', 'string', 'size:3'],
            'opening_balance' => ['nullable', 'numeric'],
            'is_active' => ['nullable', 'boolean'],
        ]);
    }
}
