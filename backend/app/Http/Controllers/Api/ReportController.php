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
