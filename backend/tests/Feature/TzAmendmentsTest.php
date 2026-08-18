<?php

namespace Tests\Feature;

use App\Models\AdCampaign;
use App\Models\AdminTask;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\EventSpace;
use App\Models\MenuItem;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Правки нового ТЗ: панель задатков и предоплат, задачи владельца,
 * убыток по вине администратора, сервисный сбор, грязный вес,
 * раздельная вместимость зала, таргет, прайс от владельца.
 */
class TzAmendmentsTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000099'],
            ['name' => 'Той Заказчик']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 36, 'seats' => 36, 'podium_seats' => 4,
            'price_per_seat' => 10000,          // инвойс 40 × 10 000 = 400 000
            'event_type' => 'WEDDING', 'status' => 'CONFIRMED',
        ], $overrides));
    }

    /* ------------------------- Панель задатков и предоплат (новое ТЗ) ------- */

    public function test_prepayment_turns_critical_two_weeks_before_the_banquet(): void
    {
        Sanctum::actingAs($this->owner);

        // Банкет через 10 дней — уже в красной зоне (порог 14 дней),
        // получен только задаток 50 000 из требуемых 200 000.
        $booking = $this->makeBooking();
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 50000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $row = collect($this->getJson('/api/payment-control')->assertOk()->json('data'))
            ->firstWhere('id', $booking->id);

        $this->assertNotNull($row);
        $this->assertSame('critical', $row['severity']);
        $this->assertEqualsWithDelta(200000.0, $row['prepayment_target'], 0.01);
        $this->assertEqualsWithDelta(150000.0, $row['prepayment_gap'], 0.01);

        $prepayment = collect($row['stages'])->firstWhere('key', 'prepayment');
        $this->assertSame('critical', $prepayment['severity']);
        $this->assertStringContainsString('ВОЗЬМИТЕ предоплату', $prepayment['hint']);
    }

    public function test_far_away_banquet_without_prepayment_is_not_critical_yet(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking(['date' => now()->addDays(60)->toDateString()]);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 70000,
            'method' => 'card', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $row = collect($this->getJson('/api/payment-control')->assertOk()->json('data'))
            ->firstWhere('id', $booking->id);

        $this->assertSame('ok', $row['severity']);
        $this->assertSame('idle', collect($row['stages'])->firstWhere('key', 'prepayment')['severity']);
    }

    public function test_cash_stays_visible_until_it_is_handed_over_to_the_owner(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking();
        $payment = $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 80000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->subDays(3)->toDateString(),
        ]);

        $before = $this->getJson('/api/payment-control/cash-on-hand')->assertOk()->json();
        $this->assertEqualsWithDelta(80000.0, $before['total'], 0.01);

        $this->postJson('/api/payment-control/hand-over', [
            'payment_ids' => [$payment->id], 'note' => 'Передано лично',
        ])->assertOk();

        $after = $this->getJson('/api/payment-control/cash-on-hand')->assertOk()->json();
        $this->assertEqualsWithDelta(0.0, $after['total'], 0.01);
        $this->assertDatabaseHas('audit_logs', ['action' => 'cash_handover']);
    }

    public function test_purchase_without_prepayment_raises_the_admin_fault_risk_flag(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking();
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 50000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        // Администратор отметил, что закуп сделан — при этом 50% не собраны.
        $this->postJson("/api/events/{$booking->id}/purchase-done")->assertOk();

        $row = collect($this->getJson('/api/payment-control')->assertOk()->json('data'))
            ->firstWhere('id', $booking->id);

        $this->assertTrue($row['purchase_started']);
        $this->assertTrue($row['at_risk']);
    }

    public function test_only_the_owner_marks_a_banquet_as_an_admin_fault_loss(): void
    {
        $booking = $this->makeBooking(['status' => 'CANCELLED']);

        Sanctum::actingAs($this->manager);
        $this->postJson("/api/events/{$booking->id}/admin-fault", [
            'admin_fault' => true, 'note' => 'Закуп без предоплаты', 'loss' => 120000,
        ])->assertStatus(403);

        Sanctum::actingAs($this->owner);
        $this->postJson("/api/events/{$booking->id}/admin-fault", [
            'admin_fault' => true, 'note' => 'Закуп без предоплаты, клиент пропал', 'loss' => 120000,
        ])->assertOk();

        $from = now()->subMonth()->toDateString();
        $to = now()->addMonths(2)->toDateString();
        $report = $this->getJson("/api/reports/admin-faults?date_from={$from}&date_to={$to}")->assertOk()->json();
        $this->assertSame(1, $report['totals']['cases']);
        $this->assertEqualsWithDelta(120000.0, $report['totals']['loss_total'], 0.01);
        $this->assertDatabaseHas('audit_logs', ['action' => 'admin_fault']);
    }

    /* ------------------------------ Задачи владельца администратору --------- */

    public function test_owner_assigns_a_task_and_the_admin_closes_it(): void
    {
        Sanctum::actingAs($this->owner);

        $task = $this->postJson('/api/admin-tasks', [
            'restaurant_id' => $this->restaurant->id,
            'title' => 'Собрать предоплату по субботнему тою',
            'priority' => 'HIGH',
            'due_date' => now()->addDays(2)->toDateString(),
            'assigned_to' => $this->manager->id,
        ])->assertStatus(201)->json('data');

        $this->assertDatabaseHas('app_notifications', ['type' => 'admin_task']);

        // Администратор видит задачу и закрывает ее.
        Sanctum::actingAs($this->manager);
        $list = $this->getJson('/api/admin-tasks?status=ACTIVE')->assertOk()->json();
        $this->assertSame(1, $list['totals']['open']);

        $this->putJson("/api/admin-tasks/{$task['id']}", [
            'status' => 'DONE', 'result_note' => 'Предоплата получена',
        ])->assertOk();

        $this->assertDatabaseHas('admin_tasks', ['id' => $task['id'], 'status' => 'DONE']);
        $this->assertDatabaseHas('app_notifications', ['type' => 'admin_task_done']);

        // Ставить задачи администратор не может — это роль владельца.
        $this->postJson('/api/admin-tasks', [
            'title' => 'Своя задача', 'priority' => 'LOW',
        ])->assertStatus(403);
    }

    public function test_admin_does_not_see_tasks_of_another_restaurant(): void
    {
        AdminTask::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->otherRestaurant->id,
            'title' => 'Чужая задача', 'priority' => 'NORMAL', 'status' => 'OPEN',
            'created_by' => $this->owner->id,
        ]);

        Sanctum::actingAs($this->manager);
        $data = $this->getJson('/api/admin-tasks')->assertOk()->json('data');

        $this->assertCount(0, $data);
    }

    /* -------------------------------- Сервисный сбор 10 000 ₸ (Этап 7) ------ */

    public function test_mandatory_service_fee_attaches_on_deposit_and_covers_breakage(): void
    {
        Sanctum::actingAs($this->owner);

        $fee = Service::create([
            'company_id' => $this->company->id, 'name' => 'Сервисный сбор', 'type' => 'fixed',
            'price' => 10000, 'is_mandatory' => true, 'covers_damage' => true, 'is_refundable' => false,
        ]);

        $booking = $this->makeBooking(['status' => 'AGREED']);
        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'deposit', 'amount' => 50000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(201);

        // Сбор добавился к брони сам — его не надо помнить.
        $this->assertDatabaseHas('event_booking_services', [
            'event_booking_id' => $booking->id, 'service_id' => $fee->id, 'covers_damage' => true,
        ]);

        // Бой на 6 000 ₸ полностью укрывается сбором — клиенту не доначисляется.
        $asset = \App\Models\Asset::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Тарелка', 'category' => 'dishes', 'quantity' => 200, 'unit_cost' => 2000,
        ]);
        \App\Models\AssetBreakage::create([
            'company_id' => $this->company->id, 'asset_id' => $asset->id,
            'event_booking_id' => $booking->id, 'quantity' => 3, 'penalty_amount' => 6000,
            'charge_client' => true, 'date' => now()->toDateString(),
        ]);

        $report = $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201)->json('data');
        $this->assertEqualsWithDelta(0.0, (float) $report['penalties_total'], 0.01);

        // Бой на 26 000 ₸ — сверх сбора клиент доплачивает 16 000 ₸.
        \App\Models\AssetBreakage::create([
            'company_id' => $this->company->id, 'asset_id' => $asset->id,
            'event_booking_id' => $booking->id, 'quantity' => 10, 'penalty_amount' => 20000,
            'charge_client' => true, 'date' => now()->toDateString(),
        ]);
        $report = $this->postJson("/api/events/{$booking->id}/report/generate")->assertOk()->json('data');
        $this->assertEqualsWithDelta(16000.0, (float) $report['penalties_total'], 0.01);
    }

    public function test_gift_service_is_free_for_the_client_but_costs_the_restaurant(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking();
        $furshet = Service::create([
            'company_id' => $this->company->id, 'name' => 'Фуршетный стол', 'type' => 'fixed', 'price' => 60000,
        ]);

        $this->postJson("/api/events/{$booking->id}/services", [
            'service_id' => $furshet->id, 'is_gift' => true, 'gift_cost' => 25000,
        ])->assertStatus(201);

        $data = $this->getJson("/api/events/{$booking->id}")->assertOk()->json('data');

        // Клиент за подарок не платит — инвойс остается 400 000.
        $this->assertEqualsWithDelta(0.0, $data['services_total'], 0.01);
        $this->assertEqualsWithDelta(400000.0, $data['invoice_total'], 0.01);

        // Но продукты и повар — расход банкета.
        $report = $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201)->json('data');
        $this->assertEqualsWithDelta(25000.0, (float) $report['other_direct'], 0.01);
    }

    /* ----------------------------------- Грязный вес в нормах (Блок 3) ------ */

    public function test_gross_weight_raises_planned_cost_and_purchase_demand(): void
    {
        Sanctum::actingAs($this->owner);

        $dish = MenuItem::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Салат', 'price' => 2000,
        ]);
        // 800 г чистыми при 20% отхода — это 1 кг грязными (пример из ТЗ).
        $dish->recipeItems()->create([
            'product_id' => $this->product->id, 'quantity' => 0.8, 'waste_percent' => 20,
        ]);

        $menu = \App\Models\BanquetMenu::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Той Standard', 'is_active' => true,
        ]);
        $version = $menu->versions()->create(['version' => 1, 'price_per_seat' => 10000, 'is_current' => true]);
        $version->items()->create(['menu_item_id' => $dish->id, 'plates_per_table' => 1, 'podium_plates' => 0]);

        $booking = $this->makeBooking(['banquet_menu_version_id' => $version->id]);

        $plan = $this->getJson("/api/events/{$booking->id}/plan-cost")->assertOk()->json('data');
        $line = $plan['lines'][0];

        $this->assertEqualsWithDelta(1.0, $line['ingredients'][0]['gross_per_serving'], 0.001);
        $this->assertEqualsWithDelta(0.8, $line['ingredients'][0]['qty_per_serving'], 0.001);
        // Себестоимость порции считается по грязному весу: 1 кг × 5 000 ₸.
        $this->assertEqualsWithDelta(5000.0, $line['unit_cost'], 0.01);
    }

    /* -------------------------- Вместимость зала по типу события (§3) ------- */

    public function test_hall_has_separate_limits_for_memorial_and_banquet(): void
    {
        Sanctum::actingAs($this->owner);

        $this->space->update(['capacity' => 120, 'capacity_memorial' => 120, 'capacity_banquet' => 80]);
        $booking = $this->makeBooking(['guests' => 40, 'seats' => 40, 'status' => 'AGREED']);

        // 100 гостей на банкет — сверх банкетного лимита.
        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 100, 'event_type' => 'WEDDING',
        ])->assertStatus(422)->assertJsonPath('errors.guests.0', 'Вместимость зала «Main Hall» на банкет — 80 гостей.');

        // Те же 100 гостей на поминки — проходят.
        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 100, 'event_type' => 'AS',
        ])->assertOk();
    }

    /* ------------------------------------ Таргет и прайс владельца ---------- */

    public function test_ad_spend_lands_in_the_owner_lead_source_analytics(): void
    {
        Sanctum::actingAs($this->owner);

        $this->makeBooking(['source' => 'instagram', 'status' => 'CONFIRMED']);

        AdCampaign::create([
            'company_id' => $this->company->id, 'channel' => 'instagram',
            'name' => 'Таргет на свадьбы', 'date_from' => now()->subDays(10)->toDateString(),
            'date_to' => now()->addDays(10)->toDateString(), 'spend' => 200000,
        ]);

        $data = $this->getJson('/api/owner/lead-sources?preset=month')->assertOk()->json();
        $instagram = collect($data['data'])->firstWhere('source', 'instagram');

        $this->assertEqualsWithDelta(200000.0, $instagram['ad_spend'], 0.01);
        $this->assertEqualsWithDelta(200000.0, $instagram['cost_per_lead'], 0.01);
        $this->assertNotNull($instagram['romi_percent']);
    }

    public function test_owner_updates_supplier_prices_and_history_keeps_the_move(): void
    {
        Sanctum::actingAs($this->manager);
        // Прайс ведет владелец — администратор его не переписывает.
        $this->postJson('/api/product-prices', [
            'items' => [['product_id' => $this->product->id, 'price' => 6000]],
        ])->assertStatus(403);

        Sanctum::actingAs($this->owner);
        $this->postJson('/api/product-prices', [
            'items' => [['product_id' => $this->product->id, 'price' => 6000]],
            'note' => 'По чеку поставщика',
        ])->assertStatus(201)->assertJsonPath('data.updated', 1);

        $this->assertDatabaseHas('inventory_products', ['id' => $this->product->id, 'avg_price' => 6000]);
        $this->assertDatabaseHas('product_price_history', [
            'product_id' => $this->product->id, 'price' => 6000, 'previous_price' => 5000, 'source' => 'owner',
        ]);

        $row = collect($this->getJson('/api/product-prices')->assertOk()->json('data'))
            ->firstWhere('id', $this->product->id);
        $this->assertEqualsWithDelta(20.0, $row['delta_percent'], 0.1);
    }
}
