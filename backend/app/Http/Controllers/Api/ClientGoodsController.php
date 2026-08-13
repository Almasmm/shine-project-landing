<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ClientGood;
use App\Models\EventBooking;
use App\Services\InventoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Товары клиента (§5.7): отдельная книга приемки-возврата.
 * Не собственность ресторана — в себестоимость не попадают никогда.
 * Мясо и алкоголь под счет; алкоголь — с учетом пустых бутылок.
 */
class ClientGoodsController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        return response()->json(['data' => ClientGood::with('acceptedBy:id,name')
            ->where('event_booking_id', $event->id)->orderBy('id')->get()]);
    }

    public function store(Request $request, EventBooking $event): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($event->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $event->restaurant_id);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'category' => ['required', 'in:'.implode(',', ClientGood::CATEGORIES)],
            'quantity' => ['required', 'numeric', 'min:0.001'],
            'unit' => ['nullable', 'string', 'max:20'],
            'handed_over_by' => ['nullable', 'string', 'max:120'],
            'planned_for' => ['nullable', 'date'],
            'received' => ['nullable', 'boolean'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);

        $good = ClientGood::create([
            'company_id' => $event->company_id,
            'event_booking_id' => $event->id,
            'name' => $data['name'],
            'category' => $data['category'],
            'quantity' => $data['quantity'],
            'unit' => $data['unit'] ?? 'шт',
            // Мясо и алкоголь всегда под счет (§5.7).
            'is_counted' => in_array($data['category'], ['meat', 'alcohol']),
            'handed_over_by' => $data['handed_over_by'] ?? null,
            'planned_for' => $data['planned_for'] ?? null,
            'received_at' => ($data['received'] ?? false) ? now() : null,
            'accepted_by' => ($data['received'] ?? false) ? $request->user()->id : null,
            'note' => $data['note'] ?? null,
        ]);

        AuditLog::write('client_goods_added', EventBooking::class, $event->id, null, [
            'name' => $good->name, 'qty' => (string) $good->quantity, 'counted' => $good->is_counted,
        ]);

        return response()->json(['data' => $good->load('acceptedBy:id,name')], 201);
    }

    /** Приемка: кто принял и когда — фиксируется автоматически. */
    public function receive(Request $request, ClientGood $good): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($good->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $good->booking->restaurant_id);

        if ($good->received_at) {
            throw ValidationException::withMessages(['good' => 'Уже принято.']);
        }

        $data = $request->validate([
            'quantity' => ['nullable', 'numeric', 'min:0.001'], // фактически принятое
            'handed_over_by' => ['nullable', 'string', 'max:120'],
        ]);

        $good->update([
            'quantity' => $data['quantity'] ?? $good->quantity,
            'handed_over_by' => $data['handed_over_by'] ?? $good->handed_over_by,
            'received_at' => now(),
            'accepted_by' => $request->user()->id,
        ]);

        AuditLog::write('client_goods_received', ClientGood::class, $good->id, null, [
            'qty' => (string) $good->quantity, 'by' => $request->user()->name,
        ]);

        return response()->json(['data' => $good->fresh('acceptedBy:id,name')]);
    }

    /** Возврат клиенту: под счет; для алкоголя фиксируем пустые бутылки. */
    public function returnToClient(Request $request, ClientGood $good): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($good->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $good->booking->restaurant_id);

        $data = $request->validate([
            'returned_quantity' => ['required', 'numeric', 'min:0'],
            'empty_bottles' => ['nullable', 'integer', 'min:0'],
        ]);

        if ((float) $data['returned_quantity'] > (float) $good->quantity + 0.001) {
            throw ValidationException::withMessages(['returned_quantity' => 'Вернуть больше принятого нельзя.']);
        }

        $good->update([
            'returned_quantity' => $data['returned_quantity'],
            'returned_at' => now(),
            'empty_bottles' => $good->category === 'alcohol' ? ($data['empty_bottles'] ?? $good->empty_bottles) : null,
        ]);

        AuditLog::write('client_goods_returned', ClientGood::class, $good->id, null, [
            'returned' => (string) $good->returned_quantity,
            'empty_bottles' => $good->empty_bottles,
        ]);

        return response()->json(['data' => $good->fresh('acceptedBy:id,name')]);
    }

    /**
     * Клиент забыл забрать остаток — ставим в общий склад отдельным движением
     * с нулевой стоимостью: остатки видны, себестоимость не искажается (§5.7).
     */
    public function moveToStock(Request $request, ClientGood $good, InventoryService $inventory): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($good->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $good->booking->restaurant_id);

        $data = $request->validate([
            'product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'quantity' => ['required', 'numeric', 'min:0.001'],
        ]);

        if ($good->moved_to_stock) {
            throw ValidationException::withMessages(['good' => 'Остаток уже оприходован.']);
        }

        $leftover = (float) $good->quantity - (float) $good->returned_quantity;
        if ((float) $data['quantity'] > $leftover + 0.001) {
            throw ValidationException::withMessages(['quantity' => "Невостребованный остаток — {$leftover} {$good->unit}."]);
        }

        $warehouse = \App\Models\Warehouse::where('restaurant_id', $good->booking->restaurant_id)->firstOrFail();

        $inventory->applyMovement(
            companyId: $good->company_id,
            warehouseId: $warehouse->id,
            productId: (int) $data['product_id'],
            type: 'CLIENT_LEFTOVER',
            quantity: (float) $data['quantity'],
            unitCost: 0, // нулевая стоимость: чужое не приходуем в деньги
            referenceType: ClientGood::class,
            referenceId: $good->id,
            note: "Невостребованный остаток клиента ({$good->name}) по брони {$good->booking->public_id}",
            userId: $request->user()->id,
        );

        $good->update(['moved_to_stock' => true]);

        return response()->json(['data' => $good->fresh()]);
    }
}
