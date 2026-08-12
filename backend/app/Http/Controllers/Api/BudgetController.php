<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Budget;
use App\Models\Order;
use App\Models\Transaction;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class BudgetController extends Controller
{
    use ResolvesRestaurantScope;

    /** Budgets vs actuals for a month, per restaurant. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $month = Carbon::parse($request->query('month', now()->format('Y-m')).'-01')->startOfMonth();
        $from = $month->toDateString();
        $to = $month->copy()->endOfMonth()->toDateString();

        $budgets = Budget::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereDate('month', $from)
            ->get()->keyBy('restaurant_id');

        $revenue = Order::whereIn('restaurant_id', $ids)->whereBetween('date', [$from, $to])
            ->whereNotIn('status', ['CANCELLED'])
            ->selectRaw('restaurant_id, COALESCE(SUM(total),0) as v')->groupBy('restaurant_id')->pluck('v', 'restaurant_id');

        $bySlug = function (array $slugs) use ($ids, $from, $to) {
            return Transaction::where('type', 'expense')->whereIn('status', ['APPROVED', 'PAID'])
                ->whereIn('restaurant_id', $ids)->whereBetween('date', [$from, $to])
                ->whereHas('category', fn ($q) => $q->whereIn('slug', $slugs))
                ->selectRaw('restaurant_id, COALESCE(SUM(amount),0) as v')->groupBy('restaurant_id')->pluck('v', 'restaurant_id');
        };

        $cogs = $bySlug(['products']);
        $payroll = $bySlug(['payroll']);
        $marketing = $bySlug(['marketing']);
        $operating = $bySlug(['rent', 'utilities', 'repair', 'delivery', 'other']);

        $restaurants = \App\Models\Restaurant::whereIn('id', $ids)->orderBy('sort_order')->get(['id', 'name']);

        $rows = $restaurants->map(function ($r) use ($budgets, $revenue, $cogs, $payroll, $marketing, $operating) {
            $b = $budgets[$r->id] ?? null;
            $metric = fn ($budget, $actual) => [
                'budget' => (float) $budget,
                'actual' => round((float) $actual, 2),
                'variance' => round((float) $actual - (float) $budget, 2),
                'variance_percent' => (float) $budget > 0 ? round(((float) $actual - (float) $budget) / (float) $budget * 100, 1) : null,
            ];

            return [
                'restaurant_id' => $r->id,
                'restaurant' => $r->name,
                'budget_id' => $b?->id,
                'revenue' => $metric($b?->revenue ?? 0, $revenue[$r->id] ?? 0),
                'cogs' => $metric($b?->cogs ?? 0, $cogs[$r->id] ?? 0),
                'payroll' => $metric($b?->payroll ?? 0, $payroll[$r->id] ?? 0),
                'marketing' => $metric($b?->marketing ?? 0, $marketing[$r->id] ?? 0),
                'operating' => $metric($b?->operating ?? 0, $operating[$r->id] ?? 0),
            ];
        });

        return response()->json(['data' => ['month' => $from, 'rows' => $rows]]);
    }

    public function upsert(Request $request): JsonResponse
    {
        Gate::authorize('manage-finance');

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'month' => ['required', 'date_format:Y-m'],
            'revenue' => ['nullable', 'numeric', 'min:0'],
            'cogs' => ['nullable', 'numeric', 'min:0'],
            'payroll' => ['nullable', 'numeric', 'min:0'],
            'marketing' => ['nullable', 'numeric', 'min:0'],
            'operating' => ['nullable', 'numeric', 'min:0'],
        ]);

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $budget = Budget::updateOrCreate(
            [
                'company_id' => $request->user()->company_id,
                'restaurant_id' => $data['restaurant_id'],
                'month' => $data['month'].'-01',
            ],
            collect($data)->only(['revenue', 'cogs', 'payroll', 'marketing', 'operating'])->map(fn ($v) => $v ?? 0)->all()
        );

        return response()->json(['data' => $budget]);
    }
}
