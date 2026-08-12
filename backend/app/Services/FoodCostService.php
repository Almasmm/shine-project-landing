<?php

namespace App\Services;

use App\Models\InventoryMovement;
use App\Support\Period;
use Illuminate\Support\Facades\DB;

class FoodCostService
{
    /**
     * Menu engineering: sold quantity, revenue, margin and BCG-style class per dish.
     * Based on real order_items joined to closed/legacy orders.
     */
    public function menuEngineering(int $companyId, array $restaurantIds, Period $period): array
    {
        $rows = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('menu_items', 'menu_items.id', '=', 'order_items.menu_item_id')
            ->where('orders.company_id', $companyId)
            ->whereIn('orders.restaurant_id', $restaurantIds)
            ->whereBetween('orders.date', [$period->fromDate(), $period->toDate()])
            ->whereNotIn('orders.status', ['CANCELLED'])
            ->selectRaw('menu_items.id, menu_items.name, menu_items.price,
                SUM(order_items.quantity) as qty,
                COALESCE(SUM(order_items.total),0) as revenue,
                COALESCE(SUM(order_items.cost_total),0) as recorded_cost,
                COALESCE(SUM(CASE WHEN order_items.cost_total > 0 THEN order_items.quantity ELSE 0 END),0) as qty_with_cost')
            ->groupBy('menu_items.id', 'menu_items.name', 'menu_items.price')
            ->get();

        // For legacy rows without a cost snapshot fall back to current recipe cost.
        $currentCosts = DB::table('recipe_items')
            ->join('inventory_products', 'inventory_products.id', '=', 'recipe_items.product_id')
            ->selectRaw('recipe_items.menu_item_id, COALESCE(SUM(recipe_items.quantity * inventory_products.avg_price),0) as cost')
            ->groupBy('recipe_items.menu_item_id')
            ->pluck('cost', 'menu_item_id');

        $items = $rows->map(function ($r) use ($currentCosts) {
            $qty = (float) $r->qty;
            $revenue = (float) $r->revenue;
            // Snapshot cost where recorded; legacy rows without a snapshot fall
            // back to the current recipe cost so history is not undervalued.
            $legacyQty = max($qty - (float) $r->qty_with_cost, 0);
            $cost = (float) $r->recorded_cost + $legacyQty * (float) ($currentCosts[$r->id] ?? 0);
            $profit = $revenue - $cost;

            return [
                'id' => $r->id,
                'name' => $r->name,
                'price' => (float) $r->price,
                'quantity' => $qty,
                'revenue' => round($revenue, 2),
                'food_cost' => round($cost, 2),
                'gross_profit' => round($profit, 2),
                'margin_percent' => $revenue > 0 ? round($profit / $revenue * 100, 1) : 0,
                'unit_profit' => $qty > 0 ? round($profit / $qty, 2) : 0,
            ];
        })->filter(fn ($i) => $i['quantity'] > 0)->values();

        if ($items->isEmpty()) {
            return ['items' => [], 'medians' => null];
        }

        $medianQty = $this->median($items->pluck('quantity'));
        $medianUnitProfit = $this->median($items->pluck('unit_profit'));

        $classified = $items->map(function ($i) use ($medianQty, $medianUnitProfit) {
            $popular = $i['quantity'] >= $medianQty;
            $profitable = $i['unit_profit'] >= $medianUnitProfit;
            $i['class'] = $popular
                ? ($profitable ? 'STAR' : 'PLOWHORSE')
                : ($profitable ? 'PUZZLE' : 'DOG');

            return $i;
        })->sortByDesc('revenue')->values()->all();

        return [
            'items' => $classified,
            'medians' => ['quantity' => $medianQty, 'unit_profit' => $medianUnitProfit],
        ];
    }

    /**
     * Theoretical vs actual ingredient usage: theoretical from sold recipes,
     * actual from the stock ledger (sales consumption + write-offs + shortages).
     */
    public function variance(int $companyId, array $restaurantIds, Period $period): array
    {
        // Theoretical: recipes of everything sold in the period.
        $theoretical = DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->join('recipe_items', 'recipe_items.menu_item_id', '=', 'order_items.menu_item_id')
            ->join('inventory_products', 'inventory_products.id', '=', 'recipe_items.product_id')
            ->where('orders.company_id', $companyId)
            ->whereIn('orders.restaurant_id', $restaurantIds)
            ->whereBetween('orders.date', [$period->fromDate(), $period->toDate()])
            ->whereNotIn('orders.status', ['CANCELLED'])
            ->selectRaw('inventory_products.id, inventory_products.name, inventory_products.unit, inventory_products.avg_price,
                SUM(order_items.quantity * recipe_items.quantity) as qty')
            ->groupBy('inventory_products.id', 'inventory_products.name', 'inventory_products.unit', 'inventory_products.avg_price')
            ->get()->keyBy('id');

        // Actual: negative ledger movements tied to consumption and losses.
        $actual = InventoryMovement::join('warehouses', 'warehouses.id', '=', 'inventory_movements.warehouse_id')
            ->where('inventory_movements.company_id', $companyId)
            ->whereIn('warehouses.restaurant_id', $restaurantIds)
            ->whereIn('inventory_movements.type', ['SALE_CONSUMPTION', 'ISSUE', 'WRITE_OFF', 'INVENTORY_SHORTAGE'])
            ->whereBetween('inventory_movements.created_at', [$period->fromDate().' 00:00:00', $period->toDate().' 23:59:59'])
            ->selectRaw('inventory_movements.product_id, SUM(ABS(inventory_movements.quantity)) as qty, SUM(inventory_movements.total_cost) as cost')
            ->groupBy('inventory_movements.product_id')
            ->get()->keyBy('product_id');

        $productIds = $theoretical->keys()->merge($actual->keys())->unique();
        $products = DB::table('inventory_products')->whereIn('id', $productIds)->get(['id', 'name', 'unit', 'avg_price'])->keyBy('id');

        $rows = $productIds->map(function ($id) use ($theoretical, $actual, $products) {
            $p = $products[$id] ?? null;
            if (! $p) {
                return null;
            }
            $theoQty = (float) ($theoretical[$id]->qty ?? 0);
            $actQty = (float) ($actual[$id]->qty ?? 0);
            $price = (float) $p->avg_price;
            $varianceQty = round($actQty - $theoQty, 3);

            return [
                'product_id' => $id,
                'name' => $p->name,
                'unit' => $p->unit,
                'theoretical_qty' => round($theoQty, 3),
                'actual_qty' => round($actQty, 3),
                'variance_qty' => $varianceQty,
                'variance_value' => round($varianceQty * $price, 2),
                'variance_percent' => $theoQty > 0 ? round(($actQty - $theoQty) / $theoQty * 100, 1) : null,
            ];
        })->filter()->sortByDesc(fn ($r) => abs($r['variance_value']))->values();

        return [
            'rows' => $rows->take(50)->all(),
            'totals' => [
                'theoretical_value' => round($rows->sum(fn ($r) => $r['theoretical_qty'] * (float) ($products[$r['product_id']]->avg_price ?? 0)), 2),
                'actual_value' => round($rows->sum(fn ($r) => $r['actual_qty'] * (float) ($products[$r['product_id']]->avg_price ?? 0)), 2),
                'variance_value' => round($rows->sum('variance_value'), 2),
            ],
        ];
    }

    private function median($values): float
    {
        $sorted = collect($values)->sort()->values();
        $count = $sorted->count();
        if ($count === 0) {
            return 0;
        }
        $mid = intdiv($count, 2);

        return $count % 2 ? (float) $sorted[$mid] : ((float) $sorted[$mid - 1] + (float) $sorted[$mid]) / 2;
    }
}
