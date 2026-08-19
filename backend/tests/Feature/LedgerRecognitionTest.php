<?php

namespace Tests\Feature;

use App\Models\BanquetReport;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\Transaction;
use App\Models\TransactionCategory;
use App\Support\LedgerEvent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Разделение прибыли и кассы (см. App\Support\LedgerEvent).
 *
 * Расход признаётся в момент потребления ресурса, движение денег — в
 * момент платежа. Одно событие почти никогда не бьёт по обеим сторонам
 * сразу, поэтому у транзакции два независимых признака.
 *
 * Этот шаг подготовительный: значения по умолчанию повторяют прежнее
 * поведение, разводить события начнут следующие коммиты.
 */
class LedgerRecognitionTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function expense(array $overrides = []): Transaction
    {
        $category = TransactionCategory::firstOrCreate(
            ['company_id' => $this->company->id, 'slug' => 'products', 'type' => 'expense'],
            ['name' => 'Продукты и напитки', 'cash_flow_section' => 'operating']
        );

        return Transaction::create(array_merge([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
            'category_id' => $category->id,
            'type' => 'expense',
            'status' => 'PAID',
            'amount' => 100000,
            'date' => now()->toDateString(),
            'paid_date' => now()->toDateString(),
        ], $overrides));
    }

    /** Обычная операция признаётся и в прибыли, и в кассе — как раньше. */
    public function test_plain_expense_still_hits_both_sides(): void
    {
        Sanctum::actingAs($this->owner);
        $this->expense();

        $kpi = $this->getJson('/api/dashboard/overview?preset=30d')->assertOk()->json('data.current');
        $this->assertEqualsWithDelta(100000.0, $kpi['expenses'], 0.01);

        $cash = $this->getJson('/api/reports/cash-flow?preset=30d')->assertOk()->json('data');
        $this->assertEqualsWithDelta(100000.0, $cash['total_outflows'], 0.01);
    }

    /**
     * Начисление без движения денег: продукты потреблены, деньги ушли
     * поставщику раньше. Прибыль видит расход, касса — нет.
     */
    public function test_accrual_only_expense_hits_profit_but_not_cash(): void
    {
        Sanctum::actingAs($this->owner);
        $this->expense(LedgerEvent::flags(LedgerEvent::BANQUET_COGS));

        $kpi = $this->getJson('/api/dashboard/overview?preset=30d')->assertOk()->json('data.current');
        $this->assertEqualsWithDelta(100000.0, $kpi['expenses'], 0.01);

        $cash = $this->getJson('/api/reports/cash-flow?preset=30d')->assertOk()->json('data');
        $this->assertEqualsWithDelta(0.0, $cash['total_outflows'], 0.01);
    }

    /**
     * Движение денег без начисления: оплата поставщику за товар, который
     * лежит на складе. Касса видит платёж, прибыль — нет, иначе продукты
     * спишутся дважды: и при оплате, и при выдаче на банкет.
     */
    public function test_cash_only_expense_hits_cash_but_not_profit(): void
    {
        Sanctum::actingAs($this->owner);
        $this->expense(LedgerEvent::flags(LedgerEvent::SUPPLIER_PAYMENT));

        $kpi = $this->getJson('/api/dashboard/overview?preset=30d')->assertOk()->json('data.current');
        $this->assertEqualsWithDelta(0.0, $kpi['expenses'], 0.01);

        $cash = $this->getJson('/api/reports/cash-flow?preset=30d')->assertOk()->json('data');
        $this->assertEqualsWithDelta(100000.0, $cash['total_outflows'], 0.01);
    }

    /** Признаки берутся только из таблицы признания, руками их не ставят. */
    public function test_recognition_table_drives_the_flags(): void
    {
        $this->assertSame(
            ['ledger_event' => LedgerEvent::BANQUET_COGS, 'affects_pnl' => true, 'affects_cash' => false],
            LedgerEvent::flags(LedgerEvent::BANQUET_COGS)
        );

        $this->assertSame(
            ['ledger_event' => LedgerEvent::SUPPLIER_PAYMENT, 'affects_pnl' => false, 'affects_cash' => true],
            LedgerEvent::flags(LedgerEvent::SUPPLIER_PAYMENT)
        );

        // Неизвестное событие не должно тихо выпадать из учёта.
        $unknown = LedgerEvent::flags('нет такого события');
        $this->assertTrue($unknown['affects_pnl']);
        $this->assertTrue($unknown['affects_cash']);

        // У каждого события описано, что это, когда возникает и какой датой.
        foreach (LedgerEvent::RECOGNITION as $event => $row) {
            foreach (['title', 'when', 'date', 'pnl', 'cash'] as $key) {
                $this->assertArrayHasKey($key, $row, "Событие «{$event}» описано не полностью.");
            }
        }
    }

    /* ------------------------------------------------ База расчёта отчёта - */

    private function makeBooking(string $date): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000044'],
            ['name' => 'Той Заказчик']
        );

        return EventBooking::create([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => $date,
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 30, 'seats' => 30, 'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => 'COMPLETED',
        ]);
    }

    /**
     * Отчёт подписан базой, по которой посчитан. Владелец, открывший месяц
     * до отсечки, должен видеть, что цифра не сравнима с новыми.
     */
    public function test_report_is_stamped_with_the_basis_it_was_computed_on(): void
    {
        Sanctum::actingAs($this->owner);

        $cutoff = now()->subDays(10)->toDateString();
        $this->company->update([
            'settings' => [...($this->company->settings ?? []), 'consumption_basis_from' => $cutoff],
        ]);

        $old = $this->makeBooking(now()->subDays(20)->toDateString());
        $new = $this->makeBooking(now()->subDays(3)->toDateString());

        foreach ([$old, $new] as $booking) {
            $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201);
        }

        $this->assertSame('payment', BanquetReport::where('event_booking_id', $old->id)->value('basis'));
        $this->assertSame('consumption', BanquetReport::where('event_booking_id', $new->id)->value('basis'));
    }

    /** Без даты отсечки вся история остаётся на старой базе — это правда. */
    public function test_without_a_cutoff_every_report_is_old_basis(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(now()->subDays(3)->toDateString());

        $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201);

        $this->assertSame('payment', BanquetReport::where('event_booking_id', $booking->id)->value('basis'));
    }
}
