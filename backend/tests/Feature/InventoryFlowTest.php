<?php

namespace Tests\Feature;

use App\Models\InventoryStock;
use App\Models\MenuItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class InventoryFlowTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->warehouseManager);
    }

    private function stock(): float
    {
        return (float) InventoryStock::where('warehouse_id', $this->warehouse->id)
            ->where('product_id', $this->product->id)
            ->value('quantity');
    }

    public function test_receiving_purchase_increases_stock_and_creates_movement_and_payable(): void
    {
        $po = $this->postJson('/api/purchases', [
            'supplier_id' => $this->supplier->id,
            'warehouse_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'status' => 'ORDERED',
            'items' => [
                ['product_id' => $this->product->id, 'quantity' => 10, 'unit_price' => 6000],
            ],
        ])->assertStatus(201)->json('data');

        $this->assertSame(20.0, $this->stock());

        $this->postJson("/api/purchases/{$po['id']}/status", ['status' => 'RECEIVED'])->assertOk();

        $this->assertSame(30.0, $this->stock());

        $this->assertDatabaseHas('inventory_movements', [
            'warehouse_id' => $this->warehouse->id,
            'product_id' => $this->product->id,
            'type' => 'RECEIPT',
        ]);

        $this->assertDatabaseHas('debts', [
            'type' => 'payable',
            'counterparty_id' => $this->supplier->id,
            'amount' => 60000,
        ]);

        // Weighted average: (20 * 5000 + 10 * 6000) / 30 = 5333.33
        $this->product->refresh();
        $this->assertEqualsWithDelta(5333.33, (float) $this->product->avg_price, 0.01);
    }

    public function test_write_off_decreases_stock_and_records_cost(): void
    {
        $this->postJson('/api/write-offs', [
            'warehouse_id' => $this->warehouse->id,
            'reason' => 'SPOILAGE',
            'date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->product->id, 'quantity' => 4],
            ],
        ])->assertStatus(201);

        $this->assertSame(16.0, $this->stock());

        $this->assertDatabaseHas('write_offs', ['total_cost' => 20000]); // 4 * 5000
        $this->assertDatabaseHas('inventory_movements', ['type' => 'WRITE_OFF']);
    }

    public function test_write_off_cannot_exceed_stock(): void
    {
        $this->postJson('/api/write-offs', [
            'warehouse_id' => $this->warehouse->id,
            'reason' => 'ERROR',
            'date' => now()->toDateString(),
            'items' => [
                ['product_id' => $this->product->id, 'quantity' => 999],
            ],
        ])->assertStatus(422);

        // Transaction rolled back: stock untouched, no write-off stored.
        $this->assertSame(20.0, $this->stock());
        $this->assertDatabaseCount('write_offs', 0);
    }

    public function test_transfer_moves_stock_between_warehouses(): void
    {
        $transfer = $this->postJson('/api/transfers', [
            'from_warehouse_id' => $this->warehouse->id,
            'to_warehouse_id' => $this->centralWarehouse->id,
            'items' => [
                ['product_id' => $this->product->id, 'quantity' => 5],
            ],
        ])->assertStatus(201)->json('data');

        foreach (['APPROVED', 'IN_TRANSIT', 'RECEIVED'] as $status) {
            $this->postJson("/api/transfers/{$transfer['id']}/status", ['status' => $status])->assertOk();
        }

        $this->assertSame(15.0, $this->stock());
        $this->assertSame(5.0, (float) InventoryStock::where('warehouse_id', $this->centralWarehouse->id)
            ->where('product_id', $this->product->id)->value('quantity'));
    }

    public function test_food_cost_is_calculated_from_recipe_and_avg_price(): void
    {
        $item = MenuItem::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Steak',
            'price' => 10000,
        ]);
        $item->recipeItems()->create(['product_id' => $this->product->id, 'quantity' => 0.3]);

        $data = $this->getJson("/api/menu/items/{$item->id}")->assertOk()->json('data');

        $this->assertEqualsWithDelta(1500.0, $data['food_cost'], 0.01); // 0.3 kg * 5000
        $this->assertEqualsWithDelta(15.0, $data['food_cost_percent'], 0.1);
        $this->assertEqualsWithDelta(8500.0, $data['gross_profit'], 0.01);
    }

    public function test_expense_creation_appears_in_pnl(): void
    {
        Sanctum::actingAs($this->accountant);

        $this->postJson('/api/transactions', [
            'type' => 'expense',
            'amount' => 50000,
            'date' => now()->toDateString(),
            'account_id' => $this->account->id,
            'category_id' => \App\Models\TransactionCategory::where('slug', 'products')->value('id'),
            'restaurant_id' => $this->restaurant->id,
        ])->assertStatus(201);

        $pnl = $this->getJson('/api/reports/pnl?preset=month')->assertOk()->json('data');
        $this->assertEqualsWithDelta(50000.0, $pnl['current']['cogs'], 0.01);
    }
}
