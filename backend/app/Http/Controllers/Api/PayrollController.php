<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Account;
use App\Models\AuditLog;
use App\Models\Employee;
use App\Models\Payroll;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PayrollController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-hr');
        $ids = $this->restaurantScope($request);
        $period = $request->query('period')
            ? Carbon::parse($request->query('period'))->startOfMonth()
            : now()->startOfMonth();

        $payrolls = Payroll::with(['employee:id,name,position', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->whereDate('period', $period->toDateString())
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderBy('id')
            ->paginate(min((int) $request->query('per_page', 50), 200));

        $summaryQuery = Payroll::where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->whereDate('period', $period->toDateString());

        return response()->json([...$payrolls->toArray(), 'summary' => [
            'total' => (float) (clone $summaryQuery)->sum('final_salary'),
            'paid' => (float) (clone $summaryQuery)->where('status', 'PAID')->sum('final_salary'),
            'pending' => (float) (clone $summaryQuery)->where('status', 'PENDING')->sum('final_salary'),
        ]]);
    }

    /**
     * Create payroll drafts for all active employees for a month.
     */
    public function generate(Request $request): JsonResponse
    {
        Gate::authorize('manage-payroll');
        $data = $request->validate(['period' => ['required', 'date']]);
        $period = Carbon::parse($data['period'])->startOfMonth();

        $employees = Employee::where('company_id', $request->user()->company_id)
            ->where('status', 'ACTIVE')->get();

        $created = 0;
        foreach ($employees as $employee) {
            $exists = Payroll::where('employee_id', $employee->id)
                ->whereDate('period', $period->toDateString())->exists();
            if ($exists) {
                continue;
            }

            Payroll::create([
                'company_id' => $employee->company_id,
                'restaurant_id' => $employee->restaurant_id,
                'employee_id' => $employee->id,
                'period' => $period->toDateString(),
                'base_salary' => $employee->base_salary,
                'final_salary' => $employee->base_salary,
                'status' => 'PENDING',
                'created_by' => $request->user()->id,
            ]);
            $created++;
        }

        return response()->json(['message' => "Создано начислений: {$created}.", 'created' => $created]);
    }

    public function update(Request $request, Payroll $payroll): JsonResponse
    {
        Gate::authorize('manage-payroll');
        abort_unless($payroll->company_id === $request->user()->company_id, 404);

        if ($payroll->status === 'PAID') {
            throw ValidationException::withMessages(['status' => 'Выплаченное начисление нельзя изменить.']);
        }

        $data = $request->validate([
            'base_salary' => ['required', 'numeric', 'min:0'],
            'bonuses' => ['nullable', 'numeric', 'min:0'],
            'penalties' => ['nullable', 'numeric', 'min:0'],
            'advances' => ['nullable', 'numeric', 'min:0'],
            'adjustments' => ['nullable', 'numeric'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $payroll->fill([...$data,
            'bonuses' => $data['bonuses'] ?? 0,
            'penalties' => $data['penalties'] ?? 0,
            'advances' => $data['advances'] ?? 0,
            'adjustments' => $data['adjustments'] ?? 0,
        ]);
        $payroll->recalculate();
        $payroll->save();

        return response()->json(['data' => $payroll->load('employee:id,name,position')]);
    }

    /**
     * Pay a payroll entry: creates an expense transaction in one DB transaction.
     */
    public function pay(Request $request, Payroll $payroll): JsonResponse
    {
        Gate::authorize('manage-payroll');
        abort_unless($payroll->company_id === $request->user()->company_id, 404);

        if ($payroll->status === 'PAID') {
            throw ValidationException::withMessages(['status' => 'Начисление уже выплачено.']);
        }

        $data = $request->validate([
            'account_id' => ['required', 'integer', 'exists:accounts,id'],
            'payment_date' => ['nullable', 'date'],
        ]);

        $account = Account::where('company_id', $payroll->company_id)->findOrFail($data['account_id']);

        DB::transaction(function () use ($request, $payroll, $account, $data) {
            $category = TransactionCategory::where('company_id', $payroll->company_id)
                ->where('type', 'expense')->where('slug', 'payroll')->first();

            Transaction::create([
                'company_id' => $payroll->company_id,
                'restaurant_id' => $payroll->restaurant_id,
                'account_id' => $account->id,
                'category_id' => $category?->id,
                'type' => 'expense',
                'amount' => $payroll->final_salary,
                'date' => $data['payment_date'] ?? now()->toDateString(),
                'payment_method' => 'bank_transfer',
                'counterparty_type' => Employee::class,
                'counterparty_id' => $payroll->employee_id,
                'counterparty_name' => $payroll->employee->name,
                'description' => 'Выплата зарплаты за '.$payroll->period->translatedFormat('F Y'),
                'reference_type' => Payroll::class,
                'reference_id' => $payroll->id,
                'created_by' => $request->user()->id,
            ]);

            $payroll->update([
                'status' => 'PAID',
                'payment_date' => $data['payment_date'] ?? now()->toDateString(),
                'account_id' => $account->id,
            ]);
        });

        AuditLog::write('paid', Payroll::class, $payroll->id, null, ['amount' => (string) $payroll->final_salary]);

        return response()->json(['data' => $payroll->fresh(['employee:id,name,position'])]);
    }
}
