<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GoodsReceipt;
use App\Models\PurchaseOrder;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class GoodsReceiptController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');

        $receipts = GoodsReceipt::with(['order:id,number,supplier_id', 'order.supplier:id,name', 'receiver:id,name'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->when($request->query('purchase_order_id'), fn ($q, $po) => $q->where('purchase_order_id', $po))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($receipts);
    }

    public function show(Request $request, GoodsReceipt $receipt): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($receipt->company_id === $request->user()->company_id, 404);

        return response()->json(['data' => $receipt->load(['items.product:id,name,sku,unit', 'order.supplier:id,name', 'receiver:id,name'])]);
    }

    /**
     * Partial (or full) receiving against a purchase order with actual quantities.
     */
    public function store(Request $request, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');

        $data = $request->validate([
            'purchase_order_id' => ['required', 'integer', 'exists:purchase_orders,id'],
            'note' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.received_quantity' => ['required', 'numeric', 'min:0'],
            'items.*.rejected_quantity' => ['nullable', 'numeric', 'min:0'],
        ]);

        $order = PurchaseOrder::where('company_id', $request->user()->company_id)
            ->findOrFail($data['purchase_order_id']);

        $receipt = $inventory->receiveGoods($order, $data['items'], $request->user()->id, $data['note'] ?? null);

        return response()->json(['data' => $receipt], 201);
    }
}
