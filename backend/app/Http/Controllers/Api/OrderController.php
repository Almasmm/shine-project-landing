<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\Restaurant;
use App\Services\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class OrderController extends Controller
{
    use ResolvesRestaurantScope;

    public function __construct(private readonly OrderService $orders)
    {
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');
        $ids = $this->restaurantScope($request);

        $orders = Order::with(['restaurant:id,name', 'payments'])
            ->withCount('items')
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->whereNotNull('number') // real checks, not legacy analytics rows
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s))
            ->when($request->query('date_from'), fn ($q, $d) => $q->where('date', '>=', $d))
            ->when($request->query('date_to'), fn ($q, $d) => $q->where('date', '<=', $d))
            ->when($request->query('search'), fn ($q, $s) => $q->where('number', 'like', "%{$s}%"))
            ->orderByDesc('id')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        return response()->json($orders);
    }

    public function show(Request $request, Order $order): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($order->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $order->restaurant_id);

        return response()->json(['data' => $order->load(['items.menuItem:id,name,price', 'payments.account:id,name', 'restaurant:id,name'])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('view-finance');

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'guests' => ['required', 'integer', 'min:1', 'max:200'],
            'waiter_name' => ['nullable', 'string', 'max:120'],
            'table_number' => ['nullable', 'string', 'max:20'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.menu_item_id' => ['required', 'integer', 'exists:menu_items,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
        ]);

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        $restaurant = Restaurant::findOrFail($data['restaurant_id']);

        $order = $this->orders->open($restaurant, $data, $data['items'], $request->user()->id);

        return response()->json(['data' => $order], 201);
    }

    public function updateItems(Request $request, Order $order): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($order->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $order->restaurant_id);

        $data = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.menu_item_id' => ['required', 'integer', 'exists:menu_items,id'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
            'discount' => ['nullable', 'numeric', 'min:0'],
        ]);

        if ($request->has('discount')) {
            $order->update(['discount' => $data['discount'] ?? 0]);
        }
        $this->orders->syncItems($order, $data['items']);

        return response()->json(['data' => $order->fresh(['items.menuItem'])]);
    }

    public function close(Request $request, Order $order): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($order->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $order->restaurant_id);

        $data = $request->validate([
            'payments' => ['required', 'array', 'min:1'],
            'payments.*.method' => ['required', 'in:'.implode(',', OrderPayment::METHODS)],
            'payments.*.amount' => ['required', 'numeric', 'min:0.01'],
            'payments.*.account_id' => ['nullable', 'integer', 'exists:accounts,id'],
        ]);

        $order = $this->orders->close($order, $data['payments'], $request->user()->id);

        return response()->json(['data' => $order]);
    }

    public function refund(Request $request, Order $order): JsonResponse
    {
        Gate::authorize('manage-finance');
        abort_unless($order->company_id === $request->user()->company_id, 404);

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'reason' => ['required', 'string', 'max:500'],
            'return_to_inventory' => ['nullable', 'boolean'],
        ]);

        $order = $this->orders->refund(
            $order,
            (float) $data['amount'],
            $data['reason'],
            (bool) ($data['return_to_inventory'] ?? false),
            $request->user()->id,
        );

        return response()->json(['data' => $order]);
    }

    public function cancel(Request $request, Order $order): JsonResponse
    {
        Gate::authorize('view-finance');
        abort_unless($order->company_id === $request->user()->company_id, 404);
        abort_unless($order->status === 'OPEN', 422, 'Отменить можно только открытый заказ.');

        $order->update(['status' => 'CANCELLED', 'closed_at' => now()]);
        \App\Models\AuditLog::write('cancelled', Order::class, $order->id, null, ['number' => $order->number]);

        return response()->json(['data' => $order]);
    }
}
