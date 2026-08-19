<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\InventoryStock;
use App\Models\WriteOff;
use App\Services\ReportService;
use App\Support\Period;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class ReportController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly ReportService $reports)
    {
    }

    public function pnl(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->profitAndLoss($request->user()->company_id, $ids, $period),
        ]);
    }

    public function cashFlow(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->cashFlow($request->user()->company_id, $ids, $period),
        ]);
    }

    public function comparison(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        return response()->json([
            'data' => $this->reports->restaurantPerformance($request->user()->company_id, $ids, $period),
        ]);
    }

    public function writeOffs(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = Period::fromRequest($request);

        $byReason = WriteOff::whereIn('restaurant_id', $ids)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->selectRaw('reason, COALESCE(SUM(total_cost),0) as total, COUNT(*) as documents')
            ->groupBy('reason')->get();

        $byRestaurant = WriteOff::whereIn('restaurant_id', $ids)
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->join('restaurants', 'restaurants.id', '=', 'write_offs.restaurant_id')
            ->selectRaw('restaurants.name, COALESCE(SUM(write_offs.total_cost),0) as total')
            ->groupBy('restaurants.name')->orderByDesc('total')->get();

        return response()->json(['data' => [
            'by_reason' => $byReason,
            'by_restaurant' => $byRestaurant,
            'total' => (float) $byReason->sum('total'),
        ]]);
    }

    /**
     * P&L drill-down: the primary operations behind a P&L line.
     */
    public function pnlDetails(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = \App\Support\Period::fromRequest($request);
        $line = $request->query('line', 'other_expenses');

        if ($line === 'revenue') {
            $rows = \App\Models\Order::with('restaurant:id,name')
                ->where('company_id', $request->user()->company_id)
                ->whereIn('restaurant_id', $ids)
                ->whereBetween('date', [$period->fromDate(), $period->toDate()])
                ->whereNotIn('status', ['CANCELLED'])
                ->orderByDesc('total')->limit(100)
                ->get(['id', 'number', 'restaurant_id', 'date', 'guests', 'total', 'status'])
                ->map(fn ($o) => [
                    'date' => $o->date->toDateString(),
                    'description' => ($o->number ?: 'Чек #'.$o->id).' · '.$o->guests.' гостей',
                    'counterparty' => $o->restaurant?->name,
                    'amount' => (float) $o->total,
                ]);

            return response()->json(['data' => $rows]);
        }

        $slugMap = [
            'cogs' => ['products'],
            'payroll' => ['payroll'],
            'rent' => ['rent'],
            'utilities' => ['utilities'],
            'marketing' => ['marketing'],
            'taxes' => ['taxes'],
            'other_expenses' => ['repair', 'delivery', 'other', 'equipment'],
        ];
        $slugs = $slugMap[$line] ?? $slugMap['other_expenses'];

        $rows = \App\Models\Transaction::with(['restaurant:id,name', 'category:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->whereBetween('date', [$period->fromDate(), $period->toDate()])
            ->whereHas('category', fn ($q) => $q->whereIn('slug', $slugs))
            ->orderByDesc('amount')->limit(150)
            ->get()
            ->map(fn ($t) => [
                'date' => $t->date->toDateString(),
                'description' => $t->description ?: $t->category?->name,
                'counterparty' => $t->counterparty_name ?: ($t->restaurant?->name ?? 'Вся компания'),
                'amount' => (float) $t->amount,
            ]);

        return response()->json(['data' => $rows]);
    }

    public function cashForecast(Request $request, \App\Services\AlertsService $alerts): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $days = in_array((int) $request->query('days'), [7, 14, 30]) ? (int) $request->query('days') : 14;

        return response()->json(['data' => $alerts->cashForecast($request->user()->company_id, $ids, $days)]);
    }

    public function menuEngineering(Request $request, \App\Services\FoodCostService $foodCost): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = \App\Support\Period::fromRequest($request);

        return response()->json(['data' => $foodCost->menuEngineering($request->user()->company_id, $ids, $period)]);
    }

    public function foodCostVariance(Request $request, \App\Services\FoodCostService $foodCost): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);
        $period = \App\Support\Period::fromRequest($request);

        return response()->json(['data' => $foodCost->variance($request->user()->company_id, $ids, $period)]);
    }

    /** Daily report for one restaurant and one business date. */
    public function daily(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'date' => ['required', 'date'],
        ]);
        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        $rid = (int) $data['restaurant_id'];
        $date = $data['date'];

        $orders = \App\Models\Order::where('restaurant_id', $rid)->whereDate('date', $date)
            ->whereNotIn('status', ['CANCELLED'])
            ->selectRaw('COALESCE(SUM(total),0) as revenue, COUNT(*) as orders, COALESCE(SUM(guests),0) as guests,
                COALESCE(SUM(discount),0) as discounts, COALESCE(SUM(refund),0) as refunds, COALESCE(SUM(cogs_total),0) as cogs')
            ->first();

        $byMethod = \App\Models\Order::where('restaurant_id', $rid)->whereDate('date', $date)
            ->whereNotIn('status', ['CANCELLED'])
            ->selectRaw('payment_method, COALESCE(SUM(total),0) as v')->groupBy('payment_method')->pluck('v', 'payment_method');

        $writeOffs = (float) \App\Models\WriteOff::where('restaurant_id', $rid)->whereDate('date', $date)->sum('total_cost');

        $events = \App\Models\EventBooking::with('customer:id,name')
            ->where('restaurant_id', $rid)->whereDate('date', $date)
            ->whereNotIn('status', ['CANCELLED'])
            ->get(['id', 'public_id', 'customer_id', 'guests', 'event_type', 'status', 'start_time']);

        $shiftDiff = (float) \App\Models\CashShift::where('restaurant_id', $rid)
            ->whereDate('opened_at', $date)->where('status', 'CLOSED')->sum('difference');

        $revenue = (float) $orders->revenue;

        return response()->json(['data' => [
            'date' => $date,
            'revenue' => $revenue,
            'orders' => (int) $orders->orders,
            'guests' => (int) $orders->guests,
            'average_check' => (int) $orders->orders > 0 ? round($revenue / (int) $orders->orders, 2) : 0,
            'discounts' => (float) $orders->discounts,
            'refunds' => (float) $orders->refunds,
            'cogs' => (float) $orders->cogs,
            'food_cost_percent' => $revenue > 0 ? round((float) $orders->cogs / $revenue * 100, 1) : 0,
            'by_method' => $byMethod,
            'write_offs' => $writeOffs,
            'events' => $events,
            'cash_difference' => $shiftDiff,
        ]]);
    }

    public function inventoryValue(Request $request): JsonResponse
    {
        Gate::authorize('view-reports');
        $ids = $this->restaurantScope($request);

        $rows = InventoryStock::join('warehouses', 'warehouses.id', '=', 'inventory_stocks.warehouse_id')
            ->join('inventory_products', 'inventory_products.id', '=', 'inventory_stocks.product_id')
            ->where('warehouses.company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('warehouses.restaurant_id', $ids)->orWhereNull('warehouses.restaurant_id'))
            ->selectRaw('warehouses.name as warehouse, COALESCE(SUM(inventory_stocks.quantity * inventory_products.avg_price),0) as value')
            ->groupBy('warehouses.name')->get();

        return response()->json(['data' => [
            'by_warehouse' => $rows,
            'total' => round((float) $rows->sum('value'), 2),
        ]]);
    }
}
