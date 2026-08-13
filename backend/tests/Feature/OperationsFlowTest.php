<?php

namespace Tests\Feature;

use App\Models\Account;
use App\Models\InventoryStock;
use App\Models\ProductRecipeItem;
use App\Models\InventoryProduct;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class OperationsFlowTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    private function stock(int $warehouseId, int $productId): float
    {
        return (float) InventoryStock::where('warehouse_id', $warehouseId)
            ->where('product_id', $productId)->value('quantity');
    }

    /* ------------------------------------------------------------ Shifts --- */

    public function test_cash_shift_open_close_with_expected_cash(): void
    {
        $cashAccount = Account::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Касса Alpha',
            'type' => 'cash_register',
            'opening_balance' => 0,
        ]);

        $shift = $this->postJson('/api/shifts', [
            'account_id' => $cashAccount->id,
            'opening_cash' => 50000,
        ])->assertStatus(201)->json('data');

        // Second open on same register is rejected
        $this->postJson('/api/shifts', ['account_id' => $cashAccount->id, 'opening_cash' => 0])
            ->assertStatus(422);

        // Cash sale during the shift: steak order paid in cash to this register
        $menuItem = \App\Models\MenuItem::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Dish', 'price' => 30000,
        ]);
        $order = $this->postJson('/api/orders', [
            'restaurant_id' => $this->restaurant->id, 'guests' => 2,
            'items' => [['menu_item_id' => $menuItem->id, 'quantity' => 1]],
        ])->json('data');
        $this->postJson("/api/orders/{$order['id']}/close", [
            'payments' => [['method' => 'cash', 'amount' => 30000, 'account_id' => $cashAccount->id]],
        ])->assertOk();

        // Cash out 10 000 (collection)
        $this->postJson("/api/shifts/{$shift['id']}/movements", [
            'type' => 'OUT', 'amount' => 10000, 'reason' => 'collection',
        ])->assertStatus(201);

        // Expected: 50 000 + 30 000 - 10 000 = 70 000. Actual 69 000 needs comment.
        $this->postJson("/api/shifts/{$shift['id']}/close", ['actual_cash' => 69000])
            ->assertStatus(422);

        $closed = $this->postJson("/api/shifts/{$shift['id']}/close", [
            'actual_cash' => 69000, 'comment' => 'Недостача при пересчете',
        ])->assertOk()->json('data');

        $this->assertEqualsWithDelta(70000.0, (float) $closed['expected_cash'], 0.01);
        $this->assertEqualsWithDelta(-1000.0, (float) $closed['difference'], 0.01);
        $this->assertDatabaseHas('app_notifications', ['type' => 'cash_shift_difference']);
    }

    /* ------------------------------------------------- Partial receiving --- */

    public function test_partial_receiving_with_actual_weights(): void
    {
        $po = $this->postJson('/api/purchases', [
            'supplier_id' => $this->supplier->id,
            'warehouse_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'status' => 'ORDERED',
            'items' => [['product_id' => $this->product->id, 'quantity' => 100, 'unit_price' => 6000]],
        ])->json('data');

        // First delivery: 60 kg ordered, actually weighed 59.4 kg
        $r1 = $this->postJson('/api/goods-receipts', [
            'purchase_order_id' => $po['id'],
            'items' => [['product_id' => $this->product->id, 'received_quantity' => 59.4, 'rejected_quantity' => 0.6]],
        ])->assertStatus(201)->json('data');

        $this->assertSame(79.4, $this->stock($this->warehouse->id, $this->product->id)); // 20 + 59.4
        $this->assertSame('PARTIALLY_RECEIVED', $this->getJson("/api/purchases/{$po['id']}")->json('data.status'));
        // Payable for the actually accepted value: 59.4 × 6000 = 356 400
        $this->assertDatabaseHas('debts', ['amount' => 356400]);

        // Cannot receive more than remaining
        $this->postJson('/api/goods-receipts', [
            'purchase_order_id' => $po['id'],
            'items' => [['product_id' => $this->product->id, 'received_quantity' => 50]],
        ])->assertStatus(422);

        // Second delivery completes the order
        $this->postJson('/api/goods-receipts', [
            'purchase_order_id' => $po['id'],
            'items' => [['product_id' => $this->product->id, 'received_quantity' => 40.6]],
        ])->assertStatus(201);

        $this->assertSame('RECEIVED', $this->getJson("/api/purchases/{$po['id']}")->json('data.status'));
        $this->assertSame(120.0, $this->stock($this->warehouse->id, $this->product->id));
    }

    /* ----------------------------------------------------- Inventory count --- */

    public function test_inventory_count_creates_surplus_and_shortage_movements(): void
    {
        $count = $this->postJson('/api/inventory-counts', [
            'warehouse_id' => $this->warehouse->id,
            'date' => now()->toDateString(),
        ])->assertStatus(201)->json('data');

        $item = collect($count['items'])->firstWhere('product_id', $this->product->id);
        $this->assertEqualsWithDelta(20.0, (float) $item['system_quantity'], 0.001);

        // Counted 18.5 -> shortage of 1.5
        $this->putJson("/api/inventory-counts/{$count['id']}/items", [
            'items' => [['id' => $item['id'], 'actual_quantity' => 18.5]],
        ])->assertOk();

        $completed = $this->postJson("/api/inventory-counts/{$count['id']}/complete")->assertOk()->json('data');

        $this->assertSame(18.5, $this->stock($this->warehouse->id, $this->product->id));
        $this->assertEqualsWithDelta(7500.0, (float) $completed['shortage_value'], 0.01); // 1.5 × 5000
        $this->assertDatabaseHas('inventory_movements', ['type' => 'INVENTORY_SHORTAGE']);

        // Completing twice is impossible
        $this->postJson("/api/inventory-counts/{$count['id']}/complete")->assertStatus(422);
    }

    /* --------------------------------------------------------- Production --- */

    public function test_production_consumes_ingredients_and_produces_semi_finished(): void
    {
        $sauce = InventoryProduct::create([
            'company_id' => $this->company->id, 'name' => 'Tomato Sauce', 'sku' => 'SF-1',
            'unit' => 'kg', 'avg_price' => 0, 'is_semi_finished' => true,
        ]);
        ProductRecipeItem::create(['product_id' => $sauce->id, 'ingredient_id' => $this->product->id, 'quantity' => 0.5]);

        $batch = $this->postJson('/api/production', [
            'product_id' => $sauce->id,
            'warehouse_id' => $this->warehouse->id,
            'planned_quantity' => 10,
        ])->assertStatus(201)->json('data');

        $this->postJson("/api/production/{$batch['id']}/complete", ['actual_quantity' => 10])->assertOk();

        // 10 kg sauce × 0.5 kg beef = 5 kg beef consumed
        $this->assertSame(15.0, $this->stock($this->warehouse->id, $this->product->id));
        $this->assertSame(10.0, $this->stock($this->warehouse->id, $sauce->id));
        // Batch cost: 5 kg × 5000 = 25 000 -> sauce unit cost 2500
        $this->assertEqualsWithDelta(2500.0, (float) $sauce->fresh()->avg_price, 0.01);
        $this->assertDatabaseHas('inventory_movements', ['type' => 'PRODUCTION_IN']);
        $this->assertDatabaseHas('inventory_movements', ['type' => 'PRODUCTION_OUT']);
    }

    /* --------------------------------------------------- Account transfer --- */

    public function test_account_transfer_moves_money_without_touching_pnl(): void
    {
        $cash = Account::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Касса', 'type' => 'cash_register', 'opening_balance' => 500000,
        ]);

        $pnlBefore = $this->getJson('/api/reports/pnl?preset=month')->json('data.current.net_profit');

        $this->postJson('/api/accounts/transfer', [
            'from_account_id' => $cash->id,
            'to_account_id' => $this->account->id,
            'amount' => 200000,
            'date' => now()->toDateString(),
        ])->assertStatus(201);

        $accounts = collect($this->getJson('/api/accounts')->json('data'));
        $this->assertEqualsWithDelta(300000.0, $accounts->firstWhere('id', $cash->id)['balance'], 0.01);
        $this->assertEqualsWithDelta(1200000.0, $accounts->firstWhere('id', $this->account->id)['balance'], 0.01);

        $pnlAfter = $this->getJson('/api/reports/pnl?preset=month')->json('data.current.net_profit');
        $this->assertEqualsWithDelta((float) $pnlBefore, (float) $pnlAfter, 0.01);
    }

    /* ---------------------------------------------- Expense approval flow --- */

    public function test_large_manager_expense_needs_approval_and_splits_accrual_from_payment(): void
    {
        Sanctum::actingAs($this->manager);

        $tx = $this->postJson('/api/transactions', [
            'type' => 'expense',
            'amount' => 900000, // above 500k default threshold
            'date' => now()->toDateString(),
            'account_id' => $this->account->id,
            'category_id' => \App\Models\TransactionCategory::where('slug', 'products')->value('id'),
            'restaurant_id' => $this->restaurant->id,
            'description' => 'Крупная закупка',
        ])->assertStatus(201)->json('data');

        $this->assertSame('SUBMITTED', $tx['status']);

        // Not yet in P&L (not approved) nor in accounts
        $pnl = $this->getJson('/api/reports/pnl?preset=month&restaurant_id='.$this->restaurant->id)->json('data.current');
        $this->assertEqualsWithDelta(0.0, (float) $pnl['cogs'], 0.01);

        Sanctum::actingAs($this->owner);
        $this->postJson("/api/transactions/{$tx['id']}/approve")->assertOk();

        // Approved: recognized in P&L by business date...
        $pnl = $this->getJson('/api/reports/pnl?preset=month&restaurant_id='.$this->restaurant->id)->json('data.current');
        $this->assertEqualsWithDelta(900000.0, (float) $pnl['cogs'], 0.01);

        // ...but not yet in cash flow (unpaid)
        $cf = $this->getJson('/api/reports/cash-flow?preset=month&restaurant_id='.$this->restaurant->id)->json('data');
        $this->assertEqualsWithDelta(0.0, (float) $cf['total_outflows'], 0.01);

        $this->postJson("/api/transactions/{$tx['id']}/pay", ['paid_date' => now()->toDateString()])->assertOk();

        $cf = $this->getJson('/api/reports/cash-flow?preset=month&restaurant_id='.$this->restaurant->id)->json('data');
        $this->assertEqualsWithDelta(900000.0, (float) $cf['total_outflows'], 0.01);
    }

    /* ------------------------------------------------------ Event deposit --- */

    public function test_event_deposit_confirms_event_and_hits_account(): void
    {
        $customer = \App\Models\Customer::create(['company_id' => $this->company->id, 'name' => 'VIP']);
        $event = \App\Models\EventBooking::create([
            'public_id' => 'EV-T-1', 'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id, 'customer_id' => $customer->id,
            'date' => now()->addDays(14)->toDateString(), 'start_time' => '18:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 4, 'guests' => 40, 'event_type' => 'CORPORATE',
            'status' => 'AGREED', 'agreed_amount' => 1000000,
        ]);

        $this->postJson("/api/events/{$event->id}/payments", [
            'type' => 'deposit', 'amount' => 300000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(201);

        $event->refresh();
        $this->assertSame('CONFIRMED', $event->status);
        $this->assertEqualsWithDelta(300000.0, (float) $event->deposit, 0.01);
        $this->assertDatabaseHas('transactions', ['type' => 'income', 'amount' => 300000, 'reference_id' => $event->id]);

        $profit = $this->getJson("/api/events/{$event->id}/profitability")->assertOk()->json('data');
        $this->assertEqualsWithDelta(300000.0, $profit['received'], 0.01);
        $this->assertEqualsWithDelta(700000.0, $profit['remaining'], 0.01);
        $this->assertSame('PARTIALLY_PAID', $profit['payment_status']);
    }
}
