<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryCount;
use App\Models\InventoryStock;
use App\Models\Warehouse;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class InventoryCountController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $counts = InventoryCount::with(['warehouse:id,name', 'creator:id,name'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($counts);
    }

    public function show(Request $request, InventoryCount $count): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($count->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $count->load(['items.product:id,name,sku,unit', 'warehouse:id,name', 'creator:id,name'])]);
    }

    /**
     * Start a count: snapshot current system quantities for the whole warehouse.
     */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'date' => ['required', 'date'],
        ]);

        $warehouse = Warehouse::where('company_id', $request->user()->company_id)->findOrFail($data['warehouse_id']);

        $count = DB::transaction(function () use ($request, $warehouse, $data) {
            $count = InventoryCount::create([
                'company_id' => $request->user()->company_id,
                'warehouse_id' => $warehouse->id,
                'number' => InventoryCount::generateNumber(),
                'date' => $data['date'],
                'status' => 'IN_PROGRESS',
                'created_by' => $request->user()->id,
            ]);

            $stocks = InventoryStock::with('product:id,avg_price')
                ->where('warehouse_id', $warehouse->id)->get();

            foreach ($stocks as $stock) {
                $count->items()->create([
                    'product_id' => $stock->product_id,
                    'system_quantity' => $stock->quantity,
                    'unit_cost' => $stock->product?->avg_price ?? 0,
                ]);
            }

            return $count;
        });

        return response()->json(['data' => $count->load('items.product:id,name,sku,unit')], 201);
    }

    /** Save actual counted quantities (can be done in several passes). */
    public function updateItems(Request $request, InventoryCount $count): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($count->company_id === $request->user()->company_id, 404);

        if (! in_array($count->status, ['DRAFT', 'IN_PROGRESS'])) {
            throw ValidationException::withMessages(['status' => 'Инвентаризация уже завершена.']);
        }

        $data = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'integer'],
            'items.*.actual_quantity' => ['nullable', 'numeric', 'min:0'],
        ]);

        foreach ($data['items'] as $row) {
            $count->items()->whereKey($row['id'])->update(['actual_quantity' => $row['actual_quantity']]);
        }

        return response()->json(['data' => $count->fresh('items.product:id,name,sku,unit')]);
    }

    public function complete(Request $request, InventoryCount $count, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($count->company_id === $request->user()->company_id, 404);

        $count = $inventory->completeInventoryCount($count, $request->user()->id);

        return response()->json(['data' => $count]);
    }

    public function cancel(Request $request, InventoryCount $count): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($count->company_id === $request->user()->company_id, 404);

        if (! in_array($count->status, ['DRAFT', 'IN_PROGRESS'])) {
            throw ValidationException::withMessages(['status' => 'Инвентаризация уже завершена.']);
        }

        $count->update(['status' => 'CANCELLED']);

        return response()->json(['data' => $count]);
    }
}
