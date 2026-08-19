<?php

namespace Tests\Feature;

use App\Models\BanquetMenu;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\InventoryStock;
use App\Models\MenuItem;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Stage 2: денежный контур — версии меню, плановая себестоимость по нормам,
 * выдача/возврат на банкет по средневзвешенной цене, лист закупки,
 * аллокация фиксированных затрат, отчет банкета с блокировкой.
 */
class Stage2MoneyCoreTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
        $this->restaurant->update(['seats_per_table' => 12]);
    }

    /** Меню-пакет: блюдо с нормой 0.2 кг говядины (avg 5000). */
    private function makeMenu(float $pricePerSeat = 10000): array
    {
        $dish = MenuItem::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Бешбармак',
            'price' => 3000,
        ]);
        $dish->recipeItems()->create(['product_id' => $this->product->id, 'quantity' => 0.2]);

        $payload = [
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Той-даcтархан',
            'price_per_seat' => $pricePerSeat,
            'items' => [
                ['menu_item_id' => $dish->id, 'plates_per_table' => 2, 'podium_plates' => 1],
            ],
        ];

        $menu = $this->postJson('/api/banquet-menus', $payload)->assertStatus(201)->json('data');

        return [$menu, $dish];
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000001'],
            ['name' => 'Той Клиент']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '17:00:00',
            'end_time' => '22:00:00',
            'duration_hours' => 5,
            'duration_minutes' => 300,
            'guests' => 36,
            'seats' => 36,
            'podium_seats' => 4,
            'event_type' => 'WEDDING',
            'status' => 'CONFIRMED',
        ], $overrides));
    }

    /* ------------------------------------------------ Версионирование меню --- */

    public function test_menu_version_snapshot_protects_existing_booking(): void
    {
        [$menu] = $this->makeMenu(10000);
        $versionId = $menu['current_version']['id'];

        $booking = $this->makeBooking(['status' => 'AGREED']);
        $this->putJson("/api/events/{$booking->id}", ['banquet_menu_version_id' => $versionId])->assertOk();

        $booking->refresh();
        $this->assertEqualsWithDelta(10000.0, (float) $booking->price_per_seat, 0.01);

        // Новая версия дороже — существующая бронь не двигается.
        $this->postJson("/api/banquet-menus/{$menu['id']}/versions", [
            'price_per_seat' => 12000,
            'items' => [['menu_item_id' => MenuItem::first()->id]],
        ])->assertStatus(201);

        $booking->refresh();
        $this->assertSame($versionId, $booking->banquet_menu_version_id);
        $this->assertEqualsWithDelta(10000.0, (float) $booking->price_per_seat, 0.01);

        // Старая версия перестала быть текущей.
        $versions = $this->getJson("/api/banquet-menus/{$menu['id']}")->json('data.versions');
        $this->assertCount(2, $versions);
        $this->assertFalse(collect($versions)->firstWhere('id', $versionId)['is_current']);
    }

    /* --------------------------------------------- Плановая себестоимость --- */

    public function test_planned_cost_uses_tables_and_podium_plates(): void
    {
        [$menu] = $this->makeMenu();
        $booking = $this->makeBooking();
        $booking->update(['banquet_menu_version_id' => $menu['current_version']['id']]);

        $plan = $this->getJson("/api/events/{$booking->id}/plan-cost")->assertOk()->json('data');

        // 36 мест / 12 за столом = 3 стола × 2 тарелки + подиум 1 = 7 порций.
        $this->assertSame(3, $plan['tables']);
        $this->assertSame(7, $plan['lines'][0]['servings']);
        // Порция: 0.2 кг × 5000 = 1000; итого 7 × 1000 = 7000.
        $this->assertEqualsWithDelta(1000.0, $plan['lines'][0]['unit_cost'], 0.01);
        $this->assertEqualsWithDelta(7000.0, $plan['total'], 0.01);
    }

    public function test_client_provided_items_are_excluded_from_cost(): void
    {
        $dish = MenuItem::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Мясо клиента', 'price' => 0,
        ]);
        $dish->recipeItems()->create(['product_id' => $this->product->id, 'quantity' => 1.0]);

        $menu = $this->postJson('/api/banquet-menus', [
            'restaurant_id' => $this->restaurant->id,
            'name' => 'С клиентским мясом',
            'price_per_seat' => 8000,
            'items' => [['menu_item_id' => $dish->id, 'provided_by' => 'client']],
        ])->assertStatus(201)->json('data');

        $booking = $this->makeBooking();
        $booking->update(['banquet_menu_version_id' => $menu['current_version']['id']]);

        // Товары клиента не входят в себестоимость ресторана (§5.7).
        $plan = $this->getJson("/api/events/{$booking->id}/plan-cost")->json('data');
        $this->assertEqualsWithDelta(0.0, $plan['total'], 0.01);
    }

    /* ------------------------------------------------- Выдача и возврат ------ */

    public function test_issue_and_return_shape_actual_cogs(): void
    {
        $booking = $this->makeBooking();

        // Выдача 10 кг по средней 5000 → COGS 50 000.
        $this->postJson("/api/events/{$booking->id}/stock/issue", [
            'warehouse_id' => $this->warehouse->id,
            'items' => [['product_id' => $this->product->id, 'quantity' => 10]],
        ])->assertStatus(201);

        $this->assertEqualsWithDelta(10.0, 20 - (float) InventoryStock::where('warehouse_id', $this->warehouse->id)
            ->where('product_id', $this->product->id)->value('quantity'), 0.001);

        // Возврат 3 кг → COGS честно уменьшается до 35 000.
        $stock = $this->postJson("/api/events/{$booking->id}/stock/return", [
            'warehouse_id' => $this->warehouse->id,
            'items' => [['product_id' => $this->product->id, 'quantity' => 3]],
        ])->assertStatus(201)->json('data');

        $this->assertEqualsWithDelta(35000.0, $stock['cogs_actual'], 0.01);

        // Вернуть больше выданного нельзя.
        $this->postJson("/api/events/{$booking->id}/stock/return", [
            'warehouse_id' => $this->warehouse->id,
            'items' => [['product_id' => $this->product->id, 'quantity' => 8]],
        ])->assertStatus(422);
    }

    public function test_issue_uses_moving_average_at_moment_of_issue(): void
    {
        [$menu] = $this->makeMenu();
        $booking = $this->makeBooking();

        // Приемка 10 кг по 6500 меняет среднюю: (20×5000 + 10×6500) / 30 = 5500.
        $po = $this->postJson('/api/purchases', [
            'supplier_id' => $this->supplier->id,
            'warehouse_id' => $this->warehouse->id,
            'order_date' => now()->toDateString(),
            'status' => 'ORDERED',
            'items' => [['product_id' => $this->product->id, 'quantity' => 10, 'unit_price' => 6500]],
        ])->assertStatus(201)->json('data');
        $this->postJson("/api/purchases/{$po['id']}/status", ['status' => 'RECEIVED'])->assertOk();

        $stock = $this->postJson("/api/events/{$booking->id}/stock/issue", [
            'warehouse_id' => $this->warehouse->id,
            'items' => [['product_id' => $this->product->id, 'quantity' => 2]],
        ])->assertStatus(201)->json('data');

        $this->assertEqualsWithDelta(2 * 5500.0, $stock['cogs_actual'], 0.01);
    }

    /* ----------------------------------------------------- Лист закупки ----- */

    public function test_suggested_purchase_list_is_demand_minus_stock(): void
    {
        [$menu] = $this->makeMenu();
        $versionId = $menu['current_version']['id'];

        // Два подтвержденных банкета по 7 порций × 0.2 кг = 1.4 кг каждый.
        $this->makeBooking(['banquet_menu_version_id' => $versionId]);
        $this->makeBooking([
            'banquet_menu_version_id' => $versionId,
            'date' => now()->addDays(11)->toDateString(),
        ]);

        // Остаток на складе 20 кг — дефицита нет.
        $data = $this->getJson('/api/purchases/suggested?warehouse_id='.$this->warehouse->id
            .'&date_from='.now()->toDateString().'&date_to='.now()->addDays(20)->toDateString())
            ->assertOk()->json('data');

        $row = collect($data['rows'])->firstWhere('product_id', $this->product->id);
        $this->assertEqualsWithDelta(2.8, $row['demand'], 0.001);
        $this->assertEqualsWithDelta(20.0, $row['stock'], 0.001);
        $this->assertEqualsWithDelta(0.0, $row['shortfall'], 0.001);

        // Съедаем склад до 1 кг — дефицит 1.8 кг.
        InventoryStock::where('warehouse_id', $this->warehouse->id)
            ->where('product_id', $this->product->id)->update(['quantity' => 1]);

        $data = $this->getJson('/api/purchases/suggested?warehouse_id='.$this->warehouse->id
            .'&date_from='.now()->toDateString().'&date_to='.now()->addDays(20)->toDateString())
            ->json('data');
        $row = collect($data['rows'])->firstWhere('product_id', $this->product->id);
        $this->assertEqualsWithDelta(1.8, $row['shortfall'], 0.001);
        $this->assertEqualsWithDelta(1.8 * 5000, $row['estimated_cost'], 0.01);
    }

    /* ------------------------------------- Аллокация фиксированных затрат --- */

    private function fixedExpense(float $amount, string $slug = 'rent'): void
    {
        $cat = TransactionCategory::firstOrCreate(
            ['company_id' => $this->company->id, 'slug' => $slug, 'type' => 'expense'],
            ['name' => $slug, 'cash_flow_section' => 'operating']
        );
        Transaction::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
            'category_id' => $cat->id,
            'type' => 'expense', 'status' => 'PAID',
            'amount' => $amount,
            'date' => now()->addDays(10)->startOfMonth()->addDays(2)->toDateString(),
            'paid_date' => now()->toDateString(),
        ]);
    }

    public function test_fixed_costs_allocate_per_banquet_and_by_revenue(): void
    {
        $this->fixedExpense(1000000, 'rent');

        // Два банкета в том же месяце: выручка 360k и 120k (места × цена).
        $b1 = $this->makeBooking(['price_per_seat' => 10000, 'seats' => 32, 'podium_seats' => 4]); // 36 мест
        $b2 = $this->makeBooking([
            'price_per_seat' => 10000, 'seats' => 12, 'podium_seats' => 0,
            'date' => now()->addDays(11)->toDateString(),
        ]);

        $svc = app(\App\Services\BanquetCostService::class);

        // §12 ТЗ: по умолчанию — пропорционально выручке, 360/480 и 120/480.
        $this->assertEqualsWithDelta(750000.0, $svc->allocatedFixed($b1->fresh()), 1.0);
        $this->assertEqualsWithDelta(250000.0, $svc->allocatedFixed($b2->fresh()), 1.0);

        // Деление поровну остается доступным настройкой: 1 000 000 / 2.
        $this->company->update(['settings' => [...($this->company->settings ?? []), 'allocation_method' => 'per_banquet']]);
        $this->assertEqualsWithDelta(500000.0, $svc->allocatedFixed($b1->fresh()), 0.01);
    }

    /* ------------------------------------------------- Отчет банкета -------- */

    public function test_report_lifecycle_lock_and_reopen(): void
    {
        [$menu] = $this->makeMenu(10000);
        $this->fixedExpense(700000);
        $booking = $this->makeBooking(['banquet_menu_version_id' => $menu['current_version']['id'], 'price_per_seat' => 10000]);

        // Черновик собирается из живых цифр: выручка 400k (40 мест), план 7k.
        $report = $this->postJson("/api/events/{$booking->id}/report/generate")
            ->assertStatus(201)->json('data');

        $this->assertEqualsWithDelta(400000.0, (float) $report['revenue_total'], 0.01);
        $this->assertEqualsWithDelta(7000.0, (float) $report['cogs_plan'], 0.01);
        // Gross = 400k − 7k(план, выдач нет); Net = gross − 700k аллокации.
        $this->assertEqualsWithDelta(393000.0, (float) $report['gross_margin'], 0.01);
        $this->assertEqualsWithDelta(-307000.0, (float) $report['net_profit'], 0.01);

        // Ручные поля: официанты 60 000 → gross пересчитан.
        $report = $this->putJson("/api/banquet-reports/{$report['id']}", ['staff_cost' => 60000])
            ->assertOk()->json('data');
        $this->assertEqualsWithDelta(333000.0, (float) $report['gross_margin'], 0.01);

        // Отправка администратором, утверждение — только владельцем.
        Sanctum::actingAs($this->manager);
        $this->postJson("/api/banquet-reports/{$report['id']}/submit")->assertOk();
        $this->postJson("/api/banquet-reports/{$report['id']}/approve")->assertStatus(403);

        Sanctum::actingAs($this->owner);
        $this->postJson("/api/banquet-reports/{$report['id']}/approve")->assertOk();

        // Утвержден → заблокирован: правки и пересборка отклоняются.
        $this->putJson("/api/banquet-reports/{$report['id']}", ['staff_cost' => 1])->assertStatus(422);
        Sanctum::actingAs($this->manager);
        $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(422);

        // Reopen: только владелец и только с причиной; действие в аудит-логе.
        $this->postJson("/api/banquet-reports/{$report['id']}/reopen", ['reason' => 'x'])->assertStatus(403);
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/banquet-reports/{$report['id']}/reopen", [])->assertStatus(422);
        $this->postJson("/api/banquet-reports/{$report['id']}/reopen", ['reason' => 'Ошибка в расходах'])->assertOk();

        $this->assertDatabaseHas('audit_logs', ['action' => 'reopened', 'entity_type' => \App\Models\BanquetReport::class]);
        $this->assertDatabaseHas('banquet_reports', ['id' => $report['id'], 'status' => 'DRAFT']);
    }

    public function test_cancelled_events_report_shows_kept_deposits(): void
    {
        $booking = $this->makeBooking(['status' => 'CANCELLED', 'cancelled_reason' => 'Передумали']);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $data = $this->getJson('/api/reports/cancelled-events')->assertOk()->json('data');

        $this->assertSame(1, $data['totals']['count']);
        $this->assertEqualsWithDelta(100000.0, $data['totals']['deposit_kept'], 0.01);
        $this->assertEqualsWithDelta(100000.0, $data['totals']['net_result'], 0.01);
    }
}
