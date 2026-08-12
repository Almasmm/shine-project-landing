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
            ->where('status', 'PAID')
            ->selectRaw("account_id, SUM(CASE WHEN type IN ('income', 'transfer_in') THEN amount ELSE 0 END) as income, SUM(CASE WHEN type IN ('expense', 'transfer_out') THEN amount ELSE 0 END) as expense")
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

    /**
     * Money transfer between own accounts: paired ledger entries, no P&L impact.
     */
    public function transfer(Request $request): JsonResponse
    {
        Gate::authorize('manage-finance');

        $data = $request->validate([
            'from_account_id' => ['required', 'integer', 'exists:accounts,id', 'different:to_account_id'],
            'to_account_id' => ['required', 'integer', 'exists:accounts,id'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'date' => ['required', 'date'],
            'description' => ['nullable', 'string', 'max:500'],
        ]);

        $companyId = $request->user()->company_id;
        $from = Account::where('company_id', $companyId)->findOrFail($data['from_account_id']);
        $to = Account::where('company_id', $companyId)->findOrFail($data['to_account_id']);

        $pair = \Illuminate\Support\Facades\DB::transaction(function () use ($request, $data, $from, $to, $companyId) {
            $out = Transaction::create([
                'company_id' => $companyId,
                'account_id' => $from->id,
                'type' => 'transfer_out',
                'status' => 'PAID',
                'amount' => $data['amount'],
                'date' => $data['date'],
                'paid_date' => $data['date'],
                'description' => $data['description'] ?? "Перевод: {$from->name} → {$to->name}",
                'created_by' => $request->user()->id,
            ]);

            $in = Transaction::create([
                'company_id' => $companyId,
                'account_id' => $to->id,
                'type' => 'transfer_in',
                'status' => 'PAID',
                'amount' => $data['amount'],
                'date' => $data['date'],
                'paid_date' => $data['date'],
                'description' => $data['description'] ?? "Перевод: {$from->name} → {$to->name}",
                'reference_type' => Transaction::class,
                'reference_id' => $out->id,
                'created_by' => $request->user()->id,
            ]);
            $out->update(['reference_type' => Transaction::class, 'reference_id' => $in->id]);

            return [$out, $in];
        });

        \App\Models\AuditLog::write('transfer', Account::class, $from->id, null, [
            'to' => $to->name, 'amount' => $data['amount'],
        ]);

        return response()->json(['data' => ['out' => $pair[0], 'in' => $pair[1]]], 201);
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
