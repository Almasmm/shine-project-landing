<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryProduct;
use App\Models\ProductionBatch;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class ProductionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $batches = ProductionBatch::with(['product:id,name,unit', 'warehouse:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($batches);
    }

    /** Semi-finished products with their production recipes. */
    public function semiFinished(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $products = InventoryProduct::with('productionRecipe.ingredient:id,name,unit,avg_price')
            ->where('company_id', $request->user()->company_id)
            ->where('is_semi_finished', true)
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $products]);
    }

    /** Define or update the production recipe of a semi-finished product. */
    public function saveRecipe(Request $request, InventoryProduct $product): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($product->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.ingredient_id' => ['required', 'integer', 'exists:inventory_products,id', 'different:'.$product->id],
            'items.*.quantity' => ['required', 'numeric', 'min:0.0001'],
        ]);

        DB::transaction(function () use ($product, $data) {
            $product->update(['is_semi_finished' => true]);
            $product->productionRecipe()->delete();
            foreach ($data['items'] as $row) {
                $product->productionRecipe()->create([
                    'ingredient_id' => $row['ingredient_id'],
                    'quantity' => $row['quantity'],
                ]);
            }
        });

        return response()->json(['data' => $product->fresh('productionRecipe.ingredient')]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'planned_quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $product = InventoryProduct::where('company_id', $request->user()->company_id)
            ->where('is_semi_finished', true)
            ->findOrFail($data['product_id']);

        $batch = ProductionBatch::create([
            'company_id' => $request->user()->company_id,
            'warehouse_id' => $data['warehouse_id'],
            'product_id' => $product->id,
            'number' => ProductionBatch::generateNumber(),
            'planned_quantity' => $data['planned_quantity'],
            'status' => 'DRAFT',
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $batch->load('product', 'warehouse')], 201);
    }

    /** Complete the batch with the actual output quantity. */
    public function complete(Request $request, ProductionBatch $batch, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($batch->company_id === $request->user()->company_id, 404);

        $data = $request->validate(['actual_quantity' => ['required', 'numeric', 'min:0.001']]);

        $batch = $inventory->produce($batch, (float) $data['actual_quantity'], $request->user()->id);

        return response()->json(['data' => $batch]);
    }
}
