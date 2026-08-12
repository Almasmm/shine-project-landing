<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Warehouse;
use App\Models\WriteOff;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class WriteOffController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $ids = $this->restaurantScope($request);

        $writeOffs = WriteOff::with(['restaurant:id,name', 'warehouse:id,name', 'creator:id,name'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('reason'), fn ($q, $r) => $q->where('reason', $r))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
            ->orderByDesc('date')->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($writeOffs);
    }

    public function show(Request $request, WriteOff $writeOff): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($writeOff->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $writeOff->load(['items.product:id,name,sku,unit', 'restaurant:id,name', 'warehouse:id,name', 'creator:id,name'])]);
    }

    public function store(Request $request, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'reason' => ['required', 'in:'.implode(',', WriteOff::REASONS)],
            'comment' => ['nullable', 'string', 'max:1000'],
            'date' => ['required', 'date'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $warehouse = Warehouse::where('company_id', $request->user()->company_id)->findOrFail($data['warehouse_id']);
        if ($warehouse->restaurant_id && $request->user()->role !== 'WAREHOUSE_MANAGER') {
            $this->assertRestaurantAccess($request, $warehouse->restaurant_id);
        }

        $writeOff = $inventory->createWriteOff([
            'company_id' => $request->user()->company_id,
            'restaurant_id' => $warehouse->restaurant_id,
            'warehouse_id' => $warehouse->id,
            'reason' => $data['reason'],
            'comment' => $data['comment'] ?? null,
            'date' => $data['date'],
        ], $data['items'], $request->user()->id);

        AuditLog::write('created', WriteOff::class, $writeOff->id, null, [
            'number' => $writeOff->number, 'total_cost' => $writeOff->total_cost, 'reason' => $writeOff->reason,
        ]);

        return response()->json(['data' => $writeOff], 201);
    }
}
