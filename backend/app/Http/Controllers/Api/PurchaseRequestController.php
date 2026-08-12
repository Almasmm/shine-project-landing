<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\InventoryStock;
use App\Models\PurchaseOrder;
use App\Models\PurchaseRequest;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PurchaseRequestController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $requests = PurchaseRequest::with(['warehouse:id,name', 'creator:id,name'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($requests);
    }

    public function show(Request $request, PurchaseRequest $purchaseRequest): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($purchaseRequest->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $purchaseRequest->load(['items.product:id,name,sku,unit,preferred_supplier_id', 'warehouse:id,name', 'creator:id,name'])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory'); // kitchen/warehouse staff may request

        $data = $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'reason' => ['nullable', 'string', 'max:500'],
            'required_date' => ['nullable', 'date'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        $pr = DB::transaction(function () use ($request, $data) {
            $pr = PurchaseRequest::create([
                'company_id' => $request->user()->company_id,
                'warehouse_id' => $data['warehouse_id'],
                'number' => PurchaseRequest::generateNumber(),
                'status' => 'SUBMITTED',
                'reason' => $data['reason'] ?? null,
                'required_date' => $data['required_date'] ?? null,
                'created_by' => $request->user()->id,
            ]);

            foreach ($data['items'] as $row) {
                $stock = (float) InventoryStock::where('warehouse_id', $data['warehouse_id'])
                    ->where('product_id', $row['product_id'])->value('quantity');
                $pr->items()->create([
                    'product_id' => $row['product_id'],
                    'quantity' => $row['quantity'],
                    'stock_at_request' => $stock,
                ]);
            }

            return $pr;
        });

        return response()->json(['data' => $pr->load('items.product')], 201);
    }

    public function changeStatus(Request $request, PurchaseRequest $purchaseRequest): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($purchaseRequest->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'status' => ['required', 'in:APPROVED,REJECTED'],
            'supplier_id' => ['required_if:status,APPROVED', 'nullable', 'integer', 'exists:suppliers,id'],
        ]);

        if (! in_array($purchaseRequest->status, ['SUBMITTED'])) {
            throw ValidationException::withMessages(['status' => 'Заявка уже обработана.']);
        }

        if ($data['status'] === 'REJECTED') {
            $purchaseRequest->update(['status' => 'REJECTED', 'approved_by' => $request->user()->id]);
            AuditLog::write('rejected', PurchaseRequest::class, $purchaseRequest->id, null, null);

            return response()->json(['data' => $purchaseRequest]);
        }

        // Approve -> immediately convert to a draft purchase order for the supplier.
        $po = DB::transaction(function () use ($request, $purchaseRequest, $data) {
            $po = PurchaseOrder::create([
                'company_id' => $purchaseRequest->company_id,
                'supplier_id' => $data['supplier_id'],
                'warehouse_id' => $purchaseRequest->warehouse_id,
                'number' => PurchaseOrder::generateNumber(),
                'status' => 'DRAFT',
                'order_date' => now()->toDateString(),
                'expected_date' => $purchaseRequest->required_date?->toDateString(),
                'note' => "Из заявки {$purchaseRequest->number}".($purchaseRequest->reason ? ': '.$purchaseRequest->reason : ''),
                'created_by' => $request->user()->id,
                'total' => 0,
            ]);

            $total = 0;
            foreach ($purchaseRequest->items as $item) {
                $price = (float) $item->product->avg_price;
                $lineTotal = round((float) $item->quantity * $price, 2);
                $total += $lineTotal;
                $po->items()->create([
                    'product_id' => $item->product_id,
                    'quantity' => $item->quantity,
                    'unit_price' => $price,
                    'total' => $lineTotal,
                ]);
            }
            $po->update(['total' => $total]);

            $purchaseRequest->update([
                'status' => 'CONVERTED_TO_PO',
                'approved_by' => $request->user()->id,
                'purchase_order_id' => $po->id,
            ]);

            return $po;
        });

        AuditLog::write('approved', PurchaseRequest::class, $purchaseRequest->id, null, ['purchase_order' => $po->number]);

        return response()->json(['data' => $purchaseRequest->fresh('items.product'), 'purchase_order' => $po->load('items')]);
    }
}
