<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\PurchaseOrder;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PurchaseOrderController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $orders = PurchaseOrder::with(['supplier:id,name', 'warehouse:id,name,restaurant_id'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('supplier_id'), fn ($q, $s) => $q->where('supplier_id', $s))
            ->when($request->query('warehouse_id'), fn ($q, $w) => $q->where('warehouse_id', $w))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('order_date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('order_date', '<=', $d))
            ->when($request->query('search'), fn ($q, $s) => $q->where('number', 'like', "%{$s}%"))
            ->orderByDesc('order_date')->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($orders);
    }

    public function show(Request $request, PurchaseOrder $purchase): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($purchase->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $purchase->load(['supplier', 'warehouse.restaurant:id,name', 'items.product:id,name,sku,unit'])]);
    }

    /**
     * Предложенный лист закупки (§5.6.1): суммарная плановая потребность
     * подтвержденных банкетов периода минус текущий остаток склада.
     * Расчет — черновик: администратор правит список и сам создает заказ.
     */
    public function suggested(Request $request, \App\Services\BanquetCostService $costs): JsonResponse
    {
        Gate::authorize('view-inventory');

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'date_from' => ['required', 'date'],
            'date_to' => ['required', 'date', 'after_or_equal:date_from'],
        ]);

        $warehouse = \App\Models\Warehouse::where('company_id', $request->user()->company_id)
            ->findOrFail($data['warehouse_id']);
        if ($warehouse->restaurant_id) {
            $this->assertRestaurantAccess($request, $warehouse->restaurant_id);
        }

        $list = $costs->purchaseList($request->user()->company_id, $warehouse, $data['date_from'], $data['date_to']);

        return response()->json(['data' => [
            'bookings' => $list['bookings']->map(fn ($b) => ['id' => $b->id, 'public_id' => $b->public_id, 'date' => $b->date->toDateString(), 'seats' => $b->seatsTotal()])->values(),
            'rows' => $list['rows'],
            'totals' => $list['totals'],
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $data = $this->validatePayload($request);

        $order = DB::transaction(function () use ($request, $data) {
            $order = PurchaseOrder::create([
                'company_id' => $request->user()->company_id,
                'supplier_id' => $data['supplier_id'],
                'warehouse_id' => $data['warehouse_id'],
                'number' => PurchaseOrder::generateNumber(),
                'status' => $data['status'] ?? 'DRAFT',
                'order_date' => $data['order_date'],
                'expected_date' => $data['expected_date'] ?? null,
                'note' => $data['note'] ?? null,
                'created_by' => $request->user()->id,
                'total' => 0,
            ]);

            $total = 0;
            foreach ($data['items'] as $row) {
                $lineTotal = round((float) $row['quantity'] * (float) $row['unit_price'], 2);
                $total += $lineTotal;
                $order->items()->create([
                    'product_id' => $row['product_id'],
                    'quantity' => $row['quantity'],
                    'unit_price' => $row['unit_price'],
                    'total' => $lineTotal,
                ]);
            }
            $order->update(['total' => $total]);

            return $order;
        });

        AuditLog::write('created', PurchaseOrder::class, $order->id, null, ['number' => $order->number, 'total' => $order->total]);

        return response()->json(['data' => $order->load(['supplier', 'items.product'])], 201);
    }

    public function update(Request $request, PurchaseOrder $purchase): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($purchase->company_id === $request->user()->company_id, 404);

        if (! in_array($purchase->status, ['DRAFT', 'ORDERED'])) {
            throw ValidationException::withMessages(['status' => 'Изменять можно только черновики и заказы до приемки.']);
        }

        $data = $this->validatePayload($request);

        DB::transaction(function () use ($purchase, $data) {
            $purchase->update([
                'supplier_id' => $data['supplier_id'],
                'warehouse_id' => $data['warehouse_id'],
                'order_date' => $data['order_date'],
                'expected_date' => $data['expected_date'] ?? null,
                'note' => $data['note'] ?? null,
            ]);

            $purchase->items()->delete();
            $total = 0;
            foreach ($data['items'] as $row) {
                $lineTotal = round((float) $row['quantity'] * (float) $row['unit_price'], 2);
                $total += $lineTotal;
                $purchase->items()->create([
                    'product_id' => $row['product_id'],
                    'quantity' => $row['quantity'],
                    'unit_price' => $row['unit_price'],
                    'total' => $lineTotal,
                ]);
            }
            $purchase->update(['total' => $total]);
        });

        return response()->json(['data' => $purchase->fresh(['supplier', 'items.product'])]);
    }

    public function changeStatus(Request $request, PurchaseOrder $purchase, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($purchase->company_id === $request->user()->company_id, 404);

        $data = $request->validate(['status' => ['required', 'in:'.implode(',', PurchaseOrder::STATUSES)]]);
        $old = $purchase->status;

        if ($data['status'] === 'RECEIVED') {
            $purchase = $inventory->receivePurchaseOrder($purchase, $request->user()->id);
        } else {
            $allowed = match ($old) {
                'DRAFT' => ['ORDERED', 'CANCELLED'],
                'ORDERED' => ['PARTIALLY_RECEIVED', 'CANCELLED'],
                'PARTIALLY_RECEIVED' => ['CANCELLED'],
                default => [],
            };
            if (! in_array($data['status'], $allowed)) {
                throw ValidationException::withMessages(['status' => "Недопустимый переход статуса: {$old} → {$data['status']}."]);
            }
            $purchase->update(['status' => $data['status']]);
        }

        AuditLog::write('status_changed', PurchaseOrder::class, $purchase->id, ['status' => $old], ['status' => $purchase->status]);

        return response()->json(['data' => $purchase->load(['supplier', 'warehouse', 'items.product'])]);
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'supplier_id' => ['required', 'integer', 'exists:suppliers,id'],
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'order_date' => ['required', 'date'],
            'expected_date' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:1000'],
            'status' => ['nullable', 'in:DRAFT,ORDERED'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
            'items.*.unit_price' => ['required', 'numeric', 'min:0'],
        ]);
    }
}
