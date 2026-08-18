<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\InventoryProduct;
use App\Models\ProductPriceHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Цены поставщика ведет владелец (ТЗ, Блок 3): «Цены продуктов на сегодня
 * или сразу на закуп пишет хозяин ресторана, чтобы было прозрачно. А чек от
 * поставщиков отправляется хозяину, и хозяин сразу пишет и обновляет цены
 * поставщиков. И исходя от этого при заполнении отчета сразу составляется
 * калькуляция.»
 *
 * Каждая правка пишется в историю: видно, что подорожало, когда и на сколько.
 */
class ProductPriceController extends Controller
{
    /** Прайс-лист: текущая цена, предыдущая, движение. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-inventory');
        $companyId = $request->user()->company_id;

        $products = InventoryProduct::with(['category:id,name', 'preferredSupplier:id,name'])
            ->where('company_id', $companyId)
            ->where('is_active', true)
            ->when($request->query('search'), fn ($q, $s) => $q->where('name', 'like', "%{$s}%"))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->orderBy('name')
            ->get(['id', 'name', 'sku', 'unit', 'category_id', 'avg_price', 'preferred_supplier_id']);

        // Последняя ручная правка цены по каждому продукту — для дельты.
        $history = ProductPriceHistory::with('author:id,name')
            ->where('company_id', $companyId)
            ->whereIn('product_id', $products->pluck('id'))
            ->orderByDesc('effective_date')->orderByDesc('id')
            ->get()
            ->groupBy('product_id');

        return response()->json([
            'data' => $products->map(function (InventoryProduct $p) use ($history) {
                $last = $history->get($p->id)?->first();
                $prev = $last?->previous_price !== null ? (float) $last->previous_price : null;
                $price = (float) $p->avg_price;

                return [
                    'id' => $p->id,
                    'name' => $p->name,
                    'sku' => $p->sku,
                    'unit' => $p->unit,
                    'category' => $p->category?->name,
                    'supplier' => $p->preferredSupplier?->name,
                    'price' => $price,
                    'previous_price' => $prev,
                    'delta_percent' => $prev !== null && $prev > 0 ? round(($price - $prev) / $prev * 100, 1) : null,
                    'updated_at' => $last?->effective_date?->toDateString(),
                    'updated_by' => $last?->author?->name,
                    'source' => $last?->source,
                ];
            }),
        ]);
    }

    /** История цены одного продукта. */
    public function history(Request $request, InventoryProduct $product): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($product->company_id === $request->user()->company_id, 404);

        $rows = ProductPriceHistory::with(['author:id,name', 'supplier:id,name'])
            ->where('product_id', $product->id)
            ->orderByDesc('effective_date')->orderByDesc('id')
            ->limit(100)
            ->get();

        return response()->json(['data' => $rows]);
    }

    /**
     * Владелец обновляет цены по чеку поставщика — одну или пачкой.
     * Новая цена сразу идет в калькуляцию себестоимости (avg_price).
     */
    public function store(Request $request): JsonResponse
    {
        Gate::authorize('approve-reports'); // цены ведет владелец

        $data = $request->validate([
            'effective_date' => ['nullable', 'date'],
            'supplier_id' => ['nullable', 'integer', 'exists:suppliers,id'],
            'note' => ['nullable', 'string', 'max:300'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.price' => ['required', 'numeric', 'min:0'],
        ]);

        $companyId = $request->user()->company_id;
        $date = $data['effective_date'] ?? now()->toDateString();

        $saved = DB::transaction(function () use ($data, $companyId, $date, $request) {
            $rows = [];
            foreach ($data['items'] as $item) {
                $product = InventoryProduct::where('company_id', $companyId)->lockForUpdate()->find($item['product_id']);
                if (! $product) {
                    continue;
                }

                $previous = (float) $product->avg_price;
                $price = (float) $item['price'];
                if (abs($previous - $price) < 0.00005) {
                    continue; // цена не изменилась — историю не засоряем
                }

                $product->update(['avg_price' => $price]);

                $rows[] = ProductPriceHistory::create([
                    'company_id' => $companyId,
                    'product_id' => $product->id,
                    'supplier_id' => $data['supplier_id'] ?? $product->preferred_supplier_id,
                    'price' => $price,
                    'previous_price' => $previous,
                    'effective_date' => $date,
                    'source' => 'owner',
                    'note' => $data['note'] ?? null,
                    'created_by' => $request->user()->id,
                ]);
            }

            if ($rows) {
                AuditLog::write('product_prices_updated', InventoryProduct::class, null, null, [
                    'effective_date' => $date,
                    'items' => array_map(fn ($r) => [
                        'product_id' => $r->product_id,
                        'from' => (float) $r->previous_price,
                        'to' => (float) $r->price,
                    ], $rows),
                ]);
            }

            return $rows;
        });

        return response()->json(['data' => ['updated' => count($saved)]], 201);
    }
}
