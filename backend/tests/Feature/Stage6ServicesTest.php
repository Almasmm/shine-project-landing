<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\Service;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Фаза 6: услуги (fixed / per_person / percent) со снапшотами,
 * сервисный сбор в инвойсе и отчете, карточка клиента, выгрузки.
 */
class Stage6ServicesTest extends TestCase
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
            ['company_id' => $this->company->id, 'phone' => '+77770000021'],
            ['name' => 'Той Заказчик']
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

    public function test_services_shape_invoice_fixed_per_person_and_percent(): void
    {
        $booking = $this->makeBooking(); // база 40 × 10 000 = 400 000

        $led = Service::create(['company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id, 'name' => 'LED-экран', 'type' => 'fixed', 'price' => 80000]);
        $extraSetting = Service::create(['company_id' => $this->company->id, 'name' => 'Доп. сервировка', 'type' => 'per_person', 'price' => 500]);
        $fee = Service::create(['company_id' => $this->company->id, 'name' => 'Сервисный сбор', 'type' => 'percent', 'price' => 10]);

        foreach ([$led, $extraSetting, $fee] as $svc) {
            $this->postJson("/api/events/{$booking->id}/services", ['service_id' => $svc->id])->assertStatus(201);
        }

        $data = $this->getJson("/api/events/{$booking->id}")->assertOk()->json('data');

        // 80 000 + 500×40 + 10% от 400 000 = 80 000 + 20 000 + 40 000 = 140 000.
        $this->assertEqualsWithDelta(140000.0, $data['services_total'], 0.01);
        $this->assertEqualsWithDelta(540000.0, $data['invoice_total'], 0.01);

        // Дубль услуги запрещен.
        $this->postJson("/api/events/{$booking->id}/services", ['service_id' => $led->id])->assertStatus(422);
    }

    public function test_service_price_change_never_touches_attached_booking(): void
    {
        $booking = $this->makeBooking();
        $svc = Service::create(['company_id' => $this->company->id, 'name' => 'Оформление зала', 'type' => 'fixed', 'price' => 120000]);

        $this->postJson("/api/events/{$booking->id}/services", ['service_id' => $svc->id])->assertStatus(201);

        // Прайс вырос — бронь держит снапшот (§4 Menu-принцип для услуг).
        $this->putJson("/api/services/{$svc->id}", ['name' => $svc->name, 'type' => 'fixed', 'price' => 200000])->assertOk();

        $data = $this->getJson("/api/events/{$booking->id}")->json('data');
        $this->assertEqualsWithDelta(120000.0, $data['services_total'], 0.01);
    }

    public function test_report_and_contract_include_services(): void
    {
        $booking = $this->makeBooking();
        $svc = Service::create(['company_id' => $this->company->id, 'name' => 'Фуршетный стол', 'type' => 'fixed', 'price' => 60000]);
        $this->postJson("/api/events/{$booking->id}/services", ['service_id' => $svc->id])->assertStatus(201);

        $report = $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201)->json('data');
        $this->assertEqualsWithDelta(60000.0, (float) $report['revenue_services'], 0.01);
        $this->assertEqualsWithDelta(460000.0, (float) $report['revenue_total'], 0.01);

        // Договор генерируется и включает услуги (просто 200 + PDF).
        $response = $this->get("/api/events/{$booking->id}/contract");
        $response->assertOk();
        $this->assertStringStartsWith('%PDF', $response->getContent());
    }

    public function test_detach_service_recalculates_invoice(): void
    {
        $booking = $this->makeBooking();
        $svc = Service::create(['company_id' => $this->company->id, 'name' => 'Детский стол', 'type' => 'fixed', 'price' => 45000]);
        $row = $this->postJson("/api/events/{$booking->id}/services", ['service_id' => $svc->id])->json('data');

        $this->deleteJson("/api/event-services/{$row['id']}")->assertOk();

        $data = $this->getJson("/api/events/{$booking->id}")->json('data');
        $this->assertEqualsWithDelta(0.0, $data['services_total'], 0.01);
        $this->assertEqualsWithDelta(400000.0, $data['invoice_total'], 0.01);
    }

    public function test_customer_card_shows_history_and_outstanding_debt(): void
    {
        $booking = $this->makeBooking(['status' => 'COMPLETED']);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);
        Debt::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'type' => 'receivable', 'counterparty_type' => Customer::class,
            'counterparty_id' => $booking->customer_id, 'counterparty_name' => 'Той Заказчик',
            'amount' => 300000, 'paid_amount' => 0, 'status' => 'OVERDUE',
        ]);

        $data = $this->getJson("/api/customers/{$booking->customer_id}")->assertOk()->json('data');

        $this->assertSame(1, $data['stats']['total_bookings']);
        $this->assertSame(1, $data['stats']['completed']);
        $this->assertEqualsWithDelta(100000.0, $data['stats']['lifetime_value'], 0.01);
        $this->assertEqualsWithDelta(300000.0, $data['stats']['outstanding_debt'], 0.01);
        $this->assertSame($booking->public_id, $data['bookings'][0]['public_id']);
    }

    public function test_banquet_settings_are_editable_by_owner_only(): void
    {
        // Администратор не управляет настройками компании.
        Sanctum::actingAs($this->manager);
        $this->putJson('/api/settings/company', ['name' => $this->company->name])->assertStatus(403);

        // Владелец меняет буфер и метод аллокации; изменение в аудит-логе.
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/settings/company', [
            'name' => $this->company->name,
            'settings' => ['booking_gap_minutes' => 90, 'allocation_method' => 'revenue_share'],
        ])->assertOk();

        $settings = $this->company->fresh()->settings;
        $this->assertSame(90, $settings['booking_gap_minutes']);
        $this->assertSame('revenue_share', $settings['allocation_method']);
        $this->assertDatabaseHas('audit_logs', ['action' => 'settings_updated']);

        // Буфер меньше 30 минут запрещен (§5.1).
        $this->putJson('/api/settings/company', [
            'name' => $this->company->name,
            'settings' => ['booking_gap_minutes' => 15],
        ])->assertStatus(422);

        // Новый буфер реально применяется календарем: событие 12:00–15:00,
        // старт 16:00 внутри 90-минутного перерыва — занят, 16:30 — свободен.
        $this->makeBooking(['start_time' => '12:00:00', 'end_time' => '15:00:00', 'duration_minutes' => 180]);
        $date = now()->addDays(5)->toDateString();
        $slots = collect($this->getJson("/api/public/restaurants/alpha/availability?date={$date}&duration=2&event_space_id={$this->space->id}")
            ->json('data'))->keyBy('time');
        $this->assertFalse($slots['16:00']['available']);
        $this->assertTrue($slots['16:30']['available']);
    }

    public function test_related_bookings_link_into_one_group(): void
    {
        // Кудалык днем и той вечером одного клиента (§5.1).
        $kudalyk = $this->makeBooking(['event_type' => 'KUDALYK', 'start_time' => '12:00:00', 'end_time' => '15:00:00', 'duration_minutes' => 180]);
        $wedding = $this->makeBooking(['event_type' => 'WEDDING', 'event_space_id' => null]);

        $data = $this->putJson("/api/events/{$wedding->id}", ['related_booking_id' => $kudalyk->id])
            ->assertOk()->json('data');

        $this->assertNotNull($data['related_group_id']);
        $this->assertSame($kudalyk->fresh()->related_group_id, $data['related_group_id']);
        $this->assertSame($kudalyk->public_id, $data['related_bookings'][0]['public_id']);

        // И с обратной стороны группа видна.
        $back = $this->getJson("/api/events/{$kudalyk->id}")->json('data');
        $this->assertSame($wedding->public_id, $back['related_bookings'][0]['public_id']);
    }

    public function test_product_package_fields_are_editable(): void
    {
        // §5.6.7: «ящик = 12 бутылок» хранится на продукте.
        $this->putJson("/api/inventory/products/{$this->product->id}", [
            'name' => $this->product->name, 'sku' => $this->product->sku, 'unit' => 'kg',
            'package_name' => 'мешок', 'units_per_package' => 25,
        ])->assertOk();

        $this->assertDatabaseHas('inventory_products', [
            'id' => $this->product->id, 'package_name' => 'мешок', 'units_per_package' => 25,
        ]);
    }

    public function test_printable_forms_report_pdf_day_sheet_and_purchase_list(): void
    {
        [$menu] = [null];
        $booking = $this->makeBooking();
        $reportId = $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201)->json('data.id');

        // Печатная форма отчета банкета — PDF (§8).
        $pdf = $this->get("/api/banquet-reports/{$reportId}/pdf");
        $pdf->assertOk();
        $this->assertStringStartsWith('%PDF', $pdf->getContent());

        // «Лист дня»: расписание залов на дату — PDF.
        $sheet = $this->get('/api/events/day-sheet?date='.$booking->date->toDateString());
        $sheet->assertOk();
        $this->assertStringStartsWith('%PDF', $sheet->getContent());

        // Лист закупки — CSV с потребностью и дефицитом (§8).
        $dish = \App\Models\MenuItem::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Бешбармак', 'price' => 3000,
        ]);
        $dish->recipeItems()->create(['product_id' => $this->product->id, 'quantity' => 0.2]);
        $bm = \App\Models\BanquetMenu::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Той', 'is_active' => true,
        ]);
        $version = $bm->versions()->create(['version' => 1, 'price_per_seat' => 10000, 'is_current' => true]);
        $version->items()->create(['menu_item_id' => $dish->id]);
        $booking->update(['banquet_menu_version_id' => $version->id]);

        $csv = $this->get('/api/exports/purchase-list?warehouse_id='.$this->warehouse->id
            .'&date_from='.now()->toDateString().'&date_to='.now()->addDays(20)->toDateString())
            ->assertOk()->streamedContent();
        $this->assertStringContainsString('Beef', $csv);
        $this->assertStringContainsString('Дефицит', $csv);
    }

    public function test_new_export_datasets_stream_csv(): void
    {
        $booking = $this->makeBooking();
        $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201);

        $body = $this->get('/api/exports/banquet-reports?date_from='.now()->toDateString().'&date_to='.now()->addDays(30)->toDateString())
            ->assertOk()->streamedContent();
        $this->assertStringContainsString($booking->public_id, $body);
        $this->assertStringContainsString('Gross', $body);

        $this->get('/api/exports/waiter-payouts?month='.now()->format('Y-m'))->assertOk();
    }
}
