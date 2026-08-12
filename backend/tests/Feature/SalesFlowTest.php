<?php

namespace Tests\Feature;

use App\Models\InventoryStock;
use App\Models\MenuItem;
use App\Models\Transaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class SalesFlowTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    private MenuItem $steak;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);

        // Steak: 0.3 kg beef @5000 -> unit cost 1500
        $this->steak = MenuItem::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Steak',
            'price' => 10000,
        ]);
        $this->steak->recipeItems()->create(['product_id' => $this->product->id, 'quantity' => 0.3]);
    }

    private function stock(): float
    {
        return (float) InventoryStock::where('warehouse_id', $this->warehouse->id)
            ->where('product_id', $this->product->id)->value('quantity');
    }

    private function openOrder(int $qty = 2): array
    {
        return $this->postJson('/api/orders', [
            'restaurant_id' => $this->restaurant->id,
            'guests' => 2,
            'items' => [['menu_item_id' => $this->steak->id, 'quantity' => $qty]],
        ])->assertStatus(201)->json('data');
    }

    public function test_closing_order_creates_revenue_consumes_ingredients_and_snapshots_cogs(): void
    {
        $order = $this->openOrder(2); // 2 steaks = 20 000

        $this->assertSame(20.0, $this->stock());

        $closed = $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [['method' => 'card', 'amount' => 20000]],
        ])->assertOk()->json('data');

        $this->assertSame('CLOSED', $closed['status']);
        // Beef: 2 × 0.3 kg consumed
        $this->assertSame(19.4, $this->stock());
        // COGS snapshot: 2 × 0.3 × 5000 = 3000
        $this->assertEqualsWithDelta(3000.0, (float) $closed['cogs_total'], 0.01);

        // Revenue transaction landed on the bank account
        $this->assertDatabaseHas('transactions', [
            'type' => 'income',
            'amount' => 20000,
            'reference_type' => \App\Models\Order::class,
            'reference_id' => $order['id'],
        ]);
        $this->assertDatabaseHas('inventory_movements', ['type' => 'SALE_CONSUMPTION']);

        // Historical profit must not change when prices change later.
        $this->product->update(['avg_price' => 9999]);
        $item = \App\Models\OrderItem::where('order_id', $order['id'])->first();
        $this->assertEqualsWithDelta(1500.0, (float) $item->unit_cost, 0.01);
    }

    public function test_close_is_idempotent(): void
    {
        $order = $this->openOrder(1);
        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [['method' => 'cash', 'amount' => 10000]],
        ])->assertOk();

        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [['method' => 'cash', 'amount' => 10000]],
        ])->assertStatus(422);

        $this->assertSame(1, Transaction::where('reference_id', $order['id'])
            ->where('reference_type', \App\Models\Order::class)->where('type', 'income')->count());
    }

    public function test_split_payment_must_match_total(): void
    {
        $order = $this->openOrder(2); // 20 000

        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [
                ['method' => 'cash', 'amount' => 5000],
                ['method' => 'card', 'amount' => 10000],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors(['payments']);

        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [
                ['method' => 'cash', 'amount' => 5000],
                ['method' => 'card', 'amount' => 10000],
                ['method' => 'kaspi_qr', 'amount' => 5000],
            ],
        ])->assertOk();

        $this->assertDatabaseCount('order_payments', 3);
        // Cash payment went to a cash-type account if present, others to bank.
        $this->assertSame(3, Transaction::where('reference_id', $order['id'])->where('type', 'income')->count());
    }

    public function test_refund_creates_reversal_and_optionally_returns_stock(): void
    {
        $order = $this->openOrder(1); // 10 000
        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [['method' => 'card', 'amount' => 10000]],
        ])->assertOk();
        $this->assertSame(19.7, $this->stock());

        $refunded = $this->postJson("/api/orders/{$order['id']}/refund", [
            'amount' => 10000,
            'reason' => 'Гость недоволен блюдом',
            'return_to_inventory' => true,
        ])->assertOk()->json('data');

        $this->assertSame('REFUNDED', $refunded['status']);
        $this->assertSame(20.0, $this->stock()); // ingredients returned
        $this->assertDatabaseHas('transactions', ['type' => 'expense', 'amount' => 10000]);
        $this->assertDatabaseHas('inventory_movements', ['type' => 'RETURN']);

        // Cannot refund more
        $this->postJson("/api/orders/{$order['id']}/refund", [
            'amount' => 1000, 'reason' => 'x',
        ])->assertStatus(422);
    }
}
