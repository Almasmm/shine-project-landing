<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\EventBooking;
use App\Models\InventoryProduct;
use App\Models\Warehouse;
use App\Services\BanquetCostService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Себестоимость банкета: план по нормам (§5.5), выдача и возврат
 * со склада (§5.6.4–5.6.5), фактический COGS.
 */
class EventCostController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly BanquetCostService $costs)
    {
    }

    /** Плановая себестоимость до события: нормы × текущие средние цены. */
    public function planCost(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        return response()->json(['data' => $this->costs->plannedCost($event)]);
    }

    /** Выдачи/возвраты и фактический COGS банкета. */
    public function stock(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-inventory');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $issued = $this->costs->issuedByProduct($event);
        $products = InventoryProduct::whereIn('id', array_keys($issued))->get(['id', 'name', 'unit'])->keyBy('id');

        return response()->json(['data' => [
            'lines' => collect($issued)->map(fn ($r, $productId) => [
                'product_id' => (int) $productId,
                'name' => $products[$productId]->name ?? '—',
                'unit' => $products[$productId]->unit ?? '',
                'issued' => $r['qty'],
                'returned' => $r['returned'],
                'unit_cost' => $r['unit_cost'],
            ])->values(),
            'cogs_actual' => $this->costs->actualCogs($event),
            'warehouse_id' => Warehouse::where('restaurant_id', $event->restaurant_id)->value('id'),
        ]]);
    }

    /** Выдать продукты на банкет по средневзвешенной цене на момент выдачи. */
    public function issue(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $this->validateItems($request);

        $movements = $this->costs->issueToBanquet($event, (int) $data['warehouse_id'], $data['items'], $request->user()->id);

        return response()->json(['data' => [
            'movements' => count($movements),
            'cogs_actual' => $this->costs->actualCogs($event),
        ]], 201);
    }

    /** Вернуть остатки на склад — их съест следующий банкет (§5.6.5). */
    public function returnItems(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $this->validateItems($request);

        $movements = $this->costs->returnFromBanquet($event, (int) $data['warehouse_id'], $data['items'], $request->user()->id);

        return response()->json(['data' => [
            'movements' => count($movements),
            'cogs_actual' => $this->costs->actualCogs($event),
        ]], 201);
    }

    private function validateItems(Request $request): array
    {
        return $request->validate([
            'warehouse_id' => ['required', 'integer', 'exists:warehouses,id'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'items.*.quantity' => ['required', 'numeric', 'min:0.001'],
        ]);
    }
}
