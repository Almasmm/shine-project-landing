<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\InventoryCategory;
use App\Models\InventoryMovement;
use App\Models\InventoryProduct;
use App\Models\InventoryStock;
use App\Models\Warehouse;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class InventoryController extends Controller
{
    use ResolvesRestaurantScope;

    public function warehouses(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $warehouses = Warehouse::with('restaurant:id,name')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->orderBy('type')->orderBy('name')
            ->get();

        return response()->json(['data' => $warehouses]);
    }

    public function categories(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        return response()->json([
            'data' => InventoryCategory::where('company_id', $request->user()->company_id)->orderBy('sort_order')->get(),
        ]);
    }

    public function products(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $companyId = $request->user()->company_id;
        $warehouseId = $request->query('warehouse_id');

        if ($warehouseId) {
            $warehouse = Warehouse::where('company_id', $companyId)->findOrFail($warehouseId);
            if ($warehouse->restaurant_id) {
                $this->assertRestaurantAccessForInventory($request, $warehouse->restaurant_id);
            }
        }

        $stockJoin = InventoryStock::selectRaw('product_id, SUM(quantity) as qty')
            ->when($warehouseId, fn ($q) => $q->where('warehouse_id', $warehouseId))
            ->groupBy('product_id');

        $query = InventoryProduct::with(['category:id,name', 'preferredSupplier:id,name'])
            ->where('company_id', $companyId)
            ->leftJoinSub($stockJoin, 'stock', 'stock.product_id', '=', 'inventory_products.id')
            ->select('inventory_products.*', DB::raw('COALESCE(stock.qty, 0) as current_stock'))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($qq) => $qq
                ->where('inventory_products.name', 'like', "%{$s}%")
                ->orWhere('sku', 'like', "%{$s}%")))
            ->when($request->query('status') === 'low', fn ($q) => $q->havingRaw('current_stock > 0 AND current_stock <= min_stock'))
            ->when($request->query('status') === 'out', fn ($q) => $q->havingRaw('current_stock <= 0'))
            ->orderBy('inventory_products.name');

        $paginated = $query->paginate(min((int) $request->query('per_page', 25), 100));

        $paginated->getCollection()->transform(function ($p) {
            $stock = (float) $p->current_stock;
            $p->stock_value = round($stock * (float) $p->avg_price, 2);
            $p->stock_status = $stock <= 0 ? 'OUT_OF_STOCK' : ($stock <= (float) $p->min_stock ? 'LOW_STOCK' : 'IN_STOCK');

            return $p;
        });

        return response()->json($paginated);
    }

    public function storeProduct(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $data = $this->validateProduct($request);

        $product = InventoryProduct::create([...$data, 'company_id' => $request->user()->company_id]);

        return response()->json(['data' => $product], 201);
    }

    public function updateProduct(Request $request, InventoryProduct $product): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($product->company_id === $request->user()->company_id, 404);

        $product->update($this->validateProduct($request, $product->id));

        return response()->json(['data' => $product]);
    }

    public function movements(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);
        $companyId = $request->user()->company_id;

        $movements = InventoryMovement::with(['product:id,name,sku,unit', 'warehouse:id,name,restaurant_id', 'creator:id,name'])
            ->where('company_id', $companyId)
            ->whereHas('warehouse', fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('warehouse_id'), fn ($q, $w) => $q->where('warehouse_id', $w))
            ->when($request->query('product_id'), fn ($q, $p) => $q->where('product_id', $p))
            ->when($request->query('type'), fn ($q, $t) => $q->where('type', $t))
            ->when($request->query('date_from'), fn ($q, $d) => $q->whereDate('created_at', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->whereDate('created_at', '<=', $d))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($movements);
    }

    public function adjust(Request $request, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'quantity' => ['required', 'numeric', 'not_in:0'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $warehouse = Warehouse::where('company_id', $request->user()->company_id)->findOrFail($data['warehouse_id']);
        if ($warehouse->restaurant_id) {
            $this->assertRestaurantAccessForInventory($request, $warehouse->restaurant_id);
        }

        $product = InventoryProduct::where('company_id', $request->user()->company_id)->findOrFail($data['product_id']);

        $movement = DB::transaction(fn () => $inventory->applyMovement(
            companyId: $request->user()->company_id,
            warehouseId: $warehouse->id,
            productId: $product->id,
            type: 'ADJUSTMENT',
            quantity: (float) $data['quantity'],
            unitCost: (float) $product->avg_price,
            note: $data['note'] ?? 'Инвентаризационная корректировка',
            userId: $request->user()->id,
        ));

        \App\Models\AuditLog::write('inventory_adjustment', InventoryProduct::class, $product->id, null, [
            'warehouse_id' => $warehouse->id, 'quantity' => $data['quantity'],
        ]);

        return response()->json(['data' => $movement->load('product', 'warehouse')], 201);
    }

    private function assertRestaurantAccessForInventory(Request $request, int $restaurantId): void
    {
        $this->assertRestaurantAccess($request, $restaurantId);
    }

    private function validateProduct(Request $request, ?int $ignoreId = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'sku' => ['required', 'string', 'max:60', 'unique:inventory_products,sku,'.($ignoreId ?? 'NULL').',id,company_id,'.$request->user()->company_id],
            'category_id' => ['nullable', 'integer', 'exists:inventory_categories,id'],
            'unit' => ['required', 'in:kg,g,l,ml,pcs'],
            'min_stock' => ['nullable', 'numeric', 'min:0'],
            'avg_price' => ['nullable', 'numeric', 'min:0'],
            'preferred_supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
            'is_active' => ['nullable', 'boolean'],
            // Упаковка (§5.6.7): «ящик» = N базовых единиц.
            'package_name' => ['nullable', 'string', 'max:40'],
            'units_per_package' => ['nullable', 'numeric', 'min:0.001'],
        ]);
    }
}
