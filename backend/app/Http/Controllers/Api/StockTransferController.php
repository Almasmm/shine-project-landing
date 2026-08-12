<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\StockTransfer;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class StockTransferController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $transfers = StockTransfer::with(['fromWarehouse:id,name', 'toWarehouse:id,name'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($transfers);
    }

    public function show(Request $request, StockTransfer $transfer): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($transfer->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $transfer->load(['items.product:id,name,sku,unit', 'fromWarehouse', 'toWarehouse'])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'from_warehouse_id' => ['required', 'integer', 'exists:warehouses,id', 'different:to_warehouse_id'],
            'to_warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'note' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $transfer = DB::transaction(function () use ($request, $data) {
            $transfer = StockTransfer::create([
                'company_id' => $request->user()->company_id,
                'from_warehouse_id' => $data['from_warehouse_id'],
                'to_warehouse_id' => $data['to_warehouse_id'],
                'number' => StockTransfer::generateNumber(),
                'status' => 'REQUESTED',
                'note' => $data['note'] ?? null,
                'created_by' => $request->user()->id,
            ]);

            foreach ($data['items'] as $row) {
                $transfer->items()->create([
                    'product_id' => $row['product_id'],
                    'quantity' => $row['quantity'],
                ]);
            }

            return $transfer;
        });

        return response()->json(['data' => $transfer->load(['items.product', 'fromWarehouse', 'toWarehouse'])], 201);
    }

    public function changeStatus(Request $request, StockTransfer $transfer, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($transfer->company_id === $request->user()->company_id, 404);

        $data = $request->validate(['status' => ['required', 'in:'.implode(',', StockTransfer::STATUSES)]]);
        $old = $transfer->status;

        if ($data['status'] === 'RECEIVED') {
            $transfer = $inventory->receiveTransfer($transfer, $request->user()->id);
        } elseif ($data['status'] === 'IN_TRANSIT') {
            // Shipping deducts source stock — goods become IN_TRANSIT.
            $transfer = $inventory->shipTransfer($transfer, $request->user()->id);
        } else {
            $allowed = match ($old) {
                'DRAFT' => ['REQUESTED', 'CANCELLED'],
                'REQUESTED' => ['APPROVED', 'CANCELLED'],
                'APPROVED' => ['IN_TRANSIT', 'CANCELLED'],
                'IN_TRANSIT' => ['CANCELLED'],
                default => [],
            };
            if (! in_array($data['status'], $allowed)) {
                throw ValidationException::withMessages(['status' => "Недопустимый переход статуса: {$old} → {$data['status']}."]);
            }

            // Cancelling a shipped transfer returns the in-transit goods to the source.
            if ($old === 'IN_TRANSIT' && $data['status'] === 'CANCELLED' && $transfer->shipped_at && ! $transfer->received_at) {
                foreach ($transfer->items as $item) {
                    $inventory->applyMovement(
                        companyId: $transfer->company_id,
                        warehouseId: $transfer->from_warehouse_id,
                        productId: $item->product_id,
                        type: 'RETURN',
                        quantity: (float) $item->quantity,
                        unitCost: (float) $item->unit_cost,
                        referenceType: StockTransfer::class,
                        referenceId: $transfer->id,
                        note: "Отмена перемещения {$transfer->number}",
                        userId: $request->user()->id,
                    );
                }
            }

            $transfer->update(['status' => $data['status']]);
        }

        AuditLog::write('status_changed', StockTransfer::class, $transfer->id, ['status' => $old], ['status' => $transfer->status]);

        return response()->json(['data' => $transfer->load(['items.product', 'fromWarehouse', 'toWarehouse'])]);
    }
}
