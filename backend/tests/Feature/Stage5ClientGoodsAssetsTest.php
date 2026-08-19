<?php

namespace Tests\Feature;

use App\Models\Asset;
use App\Models\BanquetReport;
use App\Models\ClientGood;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\InventoryMovement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Stage 5: товары клиента (не в себестоимость), имущество и штрафы за бой,
 * PDF-договор, публичные банкетные пакеты, напоминания.
 */
class Stage5ClientGoodsAssetsTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000011'],
            ['name' => 'Клиент Той']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(5)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 36, 'seats' => 36, 'podium_seats' => 4,
            'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => 'CONFIRMED',
        ], $overrides));
    }

    /* ------------------------------------------------ Товары клиента (§5.7) - */

    public function test_client_goods_ledger_receive_return_and_leftover_to_stock(): void
    {
        $booking = $this->makeBooking();

        // Мясо — автоматически «под счет».
        $good = $this->postJson("/api/events/{$booking->id}/client-goods", [
            'name' => 'Конина на бешбармак', 'category' => 'meat',
            'quantity' => 40, 'unit' => 'кг', 'handed_over_by' => 'Отец жениха',
            'planned_for' => now()->addDays(4)->toDateString(),
        ])->assertStatus(201)->json('data');
        $this->assertTrue($good['is_counted']);
        $this->assertNull($good['received_at']);

        // Приемка: кто принял и фактический вес.
        $good = $this->postJson("/api/client-goods/{$good['id']}/receive", ['quantity' => 38.5])
            ->assertOk()->json('data');
        $this->assertNotNull($good['received_at']);
        $this->assertSame($this->owner->id, $good['accepted_by']['id']);

        // Возврат: больше принятого нельзя.
        $this->postJson("/api/client-goods/{$good['id']}/return", ['returned_quantity' => 50])
            ->assertStatus(422);
        $this->postJson("/api/client-goods/{$good['id']}/return", ['returned_quantity' => 30])
            ->assertOk();

        // Забытый остаток — в общий склад с нулевой стоимостью: остаток вырос,
        // а стоимость склада не изменилась (чужое не приходуем в деньги).
        $this->postJson("/api/client-goods/{$good['id']}/to-stock", [
            'product_id' => $this->product->id, 'quantity' => 8.5,
        ])->assertOk();

        $movement = InventoryMovement::where('type', 'CLIENT_LEFTOVER')->first();
        $this->assertEqualsWithDelta(8.5, (float) $movement->quantity, 0.001);
        $this->assertEqualsWithDelta(0.0, (float) $movement->total_cost, 0.001);
        $this->assertEqualsWithDelta(28.5, (float) \App\Models\InventoryStock::where('warehouse_id', $this->warehouse->id)
            ->where('product_id', $this->product->id)->value('quantity'), 0.001);
    }

    public function test_alcohol_return_tracks_empty_bottles(): void
    {
        $booking = $this->makeBooking();

        $good = $this->postJson("/api/events/{$booking->id}/client-goods", [
            'name' => 'Коньяк', 'category' => 'alcohol', 'quantity' => 24, 'unit' => 'бут', 'received' => true,
        ])->assertStatus(201)->json('data');

        $good = $this->postJson("/api/client-goods/{$good['id']}/return", [
            'returned_quantity' => 6, 'empty_bottles' => 18,
        ])->assertOk()->json('data');

        $this->assertSame(18, $good['empty_bottles']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'client_goods_returned']);
    }

    /* -------------------------------------------- Имущество и бой (§4, §5.9) - */

    public function test_breakage_reduces_stock_and_charges_client_into_report(): void
    {
        $booking = $this->makeBooking();
        $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201);

        // Тарелки — количественная позиция: остаток лежит по ресторанам.
        $asset = Asset::create([
            'company_id' => $this->company->id,
            'name' => 'Тарелка банкетная', 'category' => 'dishware',
            'tracking' => 'bulk', 'replacement_cost' => 2500,
        ]);
        \App\Models\AssetStock::create([
            'asset_id' => $asset->id, 'restaurant_id' => $this->restaurant->id, 'quantity' => 500,
        ]);

        // Бой 6 тарелок по вине гостей — штраф по восстановительной стоимости.
        $this->postJson("/api/assets/{$asset->id}/breakage", [
            'restaurant_id' => $this->restaurant->id,
            'quantity' => 6, 'event_booking_id' => $booking->id, 'charge_client' => true,
        ])->assertStatus(201);

        $stock = \App\Models\AssetStock::where('asset_id', $asset->id)
            ->where('restaurant_id', $this->restaurant->id)->firstOrFail();
        $this->assertSame(494, (int) $stock->quantity);
        $this->assertSame(6, (int) $stock->broken_quantity);

        // Штраф 6 × 2500 = 15 000 попал в отчет отдельной строкой начислений.
        $report = BanquetReport::where('event_booking_id', $booking->id)->first();
        $this->assertEqualsWithDelta(15000.0, (float) $report->penalties_total, 0.01);
        $this->assertEqualsWithDelta(400000 + 15000, (float) $report->revenue_total, 0.01);

        // Штраф без привязки к банкету невозможен; бой сверх наличия — тоже.
        $this->postJson("/api/assets/{$asset->id}/breakage", ['quantity' => 2, 'charge_client' => true])
            ->assertStatus(422);
        $this->postJson("/api/assets/{$asset->id}/breakage", ['quantity' => 9999])
            ->assertStatus(422);
    }

    /* -------------------------------------------------- Договор PDF (§5.14) - */

    public function test_contract_pdf_is_generated(): void
    {
        $booking = $this->makeBooking();
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $response = $this->get("/api/events/{$booking->id}/contract");

        $response->assertOk();
        $this->assertSame('application/pdf', $response->headers->get('content-type'));
        $this->assertStringStartsWith('%PDF', $response->getContent());
        $this->assertDatabaseHas('audit_logs', ['action' => 'contract_generated']);
    }

    /* ------------------------------------- Публичные банкетные пакеты (§6.1) - */

    public function test_public_restaurant_exposes_banquet_packages(): void
    {
        $dish = \App\Models\MenuItem::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Бешбармак', 'price' => 3000,
        ]);
        $menu = \App\Models\BanquetMenu::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Той Standard', 'is_active' => true,
        ]);
        $version = $menu->versions()->create(['version' => 1, 'price_per_seat' => 12000, 'is_current' => true]);
        $version->items()->create(['menu_item_id' => $dish->id, 'plates_per_table' => 2, 'podium_plates' => 1]);

        $data = $this->getJson('/api/public/restaurants/alpha')->assertOk()->json('data');

        $this->assertCount(1, $data['banquet_menus']);
        $this->assertSame('Той Standard', $data['banquet_menus'][0]['name']);
        $this->assertEqualsWithDelta(12000.0, $data['banquet_menus'][0]['price_per_seat'], 0.01);
        $this->assertSame('Бешбармак', $data['banquet_menus'][0]['categories'][0]['items'][0]['name']);
    }

    /* ---------------------------------------------------- Напоминания (§5.13) */

    public function test_reminders_command_creates_deduplicated_notifications(): void
    {
        // Банкет через 2 дня: 50% на закуп не собраны и официантов нет.
        $this->makeBooking(['date' => now()->addDays(2)->toDateString()]);
        // Товар клиента на завтра.
        $b2 = $this->makeBooking(['date' => now()->addDays(3)->toDateString(), 'start_time' => '12:00:00', 'end_time' => '15:00:00']);
        ClientGood::create([
            'company_id' => $this->company->id, 'event_booking_id' => $b2->id,
            'name' => 'Мясо', 'category' => 'meat', 'quantity' => 30, 'unit' => 'кг',
            'is_counted' => true, 'planned_for' => now()->addDay()->toDateString(),
        ]);

        $this->artisan('banquet:reminders')->assertSuccessful();

        // Новое ТЗ: жесткое напоминание о предоплате на закуп (красная зона — 2 недели).
        $this->assertDatabaseHas('app_notifications', ['type' => 'prepayment_due']);
        $this->assertDatabaseHas('app_notifications', ['type' => 'no_waiters']);
        $this->assertDatabaseHas('app_notifications', ['type' => 'client_goods_tomorrow']);

        // Повторный запуск в тот же день не плодит дубли.
        $count = \App\Models\AppNotification::count();
        $this->artisan('banquet:reminders')->assertSuccessful();
        $this->assertSame($count, \App\Models\AppNotification::count());
    }
}
