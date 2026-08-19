<?php

namespace Tests\Feature;

use App\Models\BanquetReport;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\InventoryStock;
use App\Models\Transaction;
use App\Services\BanquetCostService;
use App\Support\LedgerEvent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Сверка себестоимости: сумма по банкетам месяца обязана сходиться с
 * расходом на продукты в «Финансах».
 *
 * Это не разовая проверка, а страховка от тихой рассинхронизации. Ошибка
 * в этом месте не видна глазом: неверная маржа выглядит как обычное
 * число и обнаруживается через месяцы, когда владелец уже принял по ней
 * решение.
 */
class CostReconciliationTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    private BanquetCostService $costs;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        $this->costs = app(BanquetCostService::class);

        InventoryStock::updateOrCreate(
            ['warehouse_id' => $this->warehouse->id, 'product_id' => $this->product->id],
            ['quantity' => 1000]
        );
        $this->product->update(['avg_price' => 500]);
    }

    private function makeBooking(string $date, int $seq = 0): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+7777000011'.$seq],
            ['name' => 'Заказчик '.$seq]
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

    /** Расход на продукты в «Финансах» за период. */
    private function productExpenseInFinance(string $from, string $to): float
    {
        return (float) Transaction::where('company_id', $this->company->id)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereBetween('date', [$from, $to])
            ->whereHas('category', fn ($q) => $q->where('slug', 'products'))
            ->sum('amount');
    }

    /**
     * Ключевая сверка: Σ себестоимостей банкетов месяца = расход на
     * продукты в «Финансах» за тот же месяц.
     */
    public function test_sum_of_banquet_cogs_equals_product_expense_in_finance(): void
    {
        $from = now()->startOfMonth()->toDateString();
        $to = now()->endOfMonth()->toDateString();

        $first = $this->makeBooking(now()->startOfMonth()->addDays(3)->toDateString(), 1);
        $second = $this->makeBooking(now()->startOfMonth()->addDays(9)->toDateString(), 2);

        $this->costs->issueToBanquet($first, $this->warehouse->id, [
            ['product_id' => $this->product->id, 'quantity' => 20],
        ], $this->owner->id);

        $this->costs->issueToBanquet($second, $this->warehouse->id, [
            ['product_id' => $this->product->id, 'quantity' => 30],
        ], $this->owner->id);

        // Часть продуктов вернулась на склад — она не должна остаться
        // в себестоимости ни банкета, ни месяца.
        $this->costs->returnFromBanquet($second, $this->warehouse->id, [
            ['product_id' => $this->product->id, 'quantity' => 5],
        ], $this->owner->id);

        $banquetSum = round(
            $this->costs->actualCogs($first->fresh()) + $this->costs->actualCogs($second->fresh()),
            2
        );

        $this->assertEqualsWithDelta(22500.0, $banquetSum, 0.01, 'Ожидали (20 + 30 − 5) × 500 ₸.');
        $this->assertEqualsWithDelta(
            $banquetSum,
            $this->productExpenseInFinance($from, $to),
            0.01,
            'Себестоимость банкетов месяца разошлась с расходом на продукты в «Финансах».'
        );
    }

    /**
     * Оплата поставщику не создаёт расход: продукты станут расходом на
     * банкете. Иначе месяц с крупным закупом показал бы ложный провал.
     */
    public function test_paying_a_supplier_moves_cash_without_touching_profit(): void
    {
        Sanctum::actingAs($this->owner);

        $debt = Debt::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'type' => 'payable', 'counterparty_name' => $this->supplier->name,
            'amount' => 400000, 'paid_amount' => 0,
            'due_date' => now()->addDays(14)->toDateString(), 'status' => 'CURRENT',
        ]);

        $this->postJson("/api/debts/{$debt->id}/pay", [
            'amount' => 400000,
            'account_id' => $this->account->id,
            'date' => now()->toDateString(),
        ])->assertOk();

        $tx = Transaction::where('reference_type', Debt::class)->where('reference_id', $debt->id)->firstOrFail();
        $this->assertSame(LedgerEvent::SUPPLIER_PAYMENT, $tx->ledger_event);
        $this->assertFalse($tx->affects_pnl);
        $this->assertTrue($tx->affects_cash);

        // Прибыль не тронута, касса — уменьшилась.
        $kpi = $this->getJson('/api/dashboard/overview?preset=30d')->assertOk()->json('data.current');
        $this->assertEqualsWithDelta(0.0, $kpi['expenses'], 0.01);

        $cash = $this->getJson('/api/reports/cash-flow?preset=30d')->assertOk()->json('data');
        $this->assertEqualsWithDelta(400000.0, $cash['total_outflows'], 0.01);
    }

    /**
     * Отчёт банкета не должен удвоить себестоимость: она уже посчитана
     * в cogs_actual, и та же транзакция не имеет права попасть ещё и
     * в прочие прямые расходы.
     */
    public function test_banquet_report_does_not_count_cogs_twice(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking(now()->subDays(2)->toDateString(), 3);
        $this->costs->issueToBanquet($booking, $this->warehouse->id, [
            ['product_id' => $this->product->id, 'quantity' => 20],
        ], $this->owner->id);

        $this->postJson("/api/events/{$booking->id}/report/generate")->assertStatus(201);
        $report = BanquetReport::where('event_booking_id', $booking->id)->firstOrFail();

        $this->assertEqualsWithDelta(10000.0, (float) $report->cogs_actual, 0.01);
        $this->assertEqualsWithDelta(0.0, (float) $report->other_direct, 0.01,
            'Себестоимость просочилась в прочие прямые расходы — банкет посчитан дважды.');
    }

    /* --------------------------------------------------------- Персонал --- */

    /** Расход на персонал в «Финансах» за период. */
    private function staffExpenseInFinance(string $from, string $to): float
    {
        return (float) Transaction::where('company_id', $this->company->id)
            ->where('type', 'expense')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereBetween('date', [$from, $to])
            ->whereHas('category', fn ($q) => $q->whereIn('slug', ['waiters', 'cooks']))
            ->sum('amount');
    }

    /**
     * Σ начислений персоналу по банкетам месяца = расход на официантов и
     * поваров в «Финансах» за тот же месяц.
     *
     * Раньше расход появлялся в момент выплаты ведомости — через недели
     * после банкета, и свежий банкет всегда занижал затраты.
     */
    public function test_sum_of_staff_accruals_equals_staff_expense_in_finance(): void
    {
        Sanctum::actingAs($this->owner);

        \App\Models\CookRate::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'rate_per_guest' => 150, 'valid_from' => now()->subYear()->toDateString(),
        ]);

        $waiter = \App\Models\Waiter::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Айгуль', 'phone' => '+77010000123', 'status' => 'REGULAR',
            'rate_per_table' => 8000, 'podium_rate' => 3000,
        ]);

        $from = now()->startOfMonth()->toDateString();
        $to = now()->endOfMonth()->toDateString();

        $first = $this->makeBooking(now()->startOfMonth()->addDays(2)->toDateString(), 7);
        $second = $this->makeBooking(now()->startOfMonth()->addDays(6)->toDateString(), 8);

        // Смена с подиумом на первом банкете.
        $this->postJson("/api/events/{$first->id}/shifts", [
            'waiter_id' => $waiter->id, 'tables_assigned' => 2, 'serves_podium' => true,
        ])->assertStatus(201);

        // Второй банкет закрывается без официантов — только повара.
        app(BanquetCostService::class)->recogniseStaffAccrual($second, $this->owner->id);

        $expected = round(
            (float) BanquetReport::query()->getConnection()->table('waiter_shifts')
                ->where('event_booking_id', $first->id)->sum('payment')
            + $first->seatsTotal() * 150
            + $second->seatsTotal() * 150,
            2
        );

        $this->assertEqualsWithDelta(
            $expected,
            $this->staffExpenseInFinance($from, $to),
            0.01,
            'Начисления персоналу по банкетам разошлись с расходом в «Финансах».'
        );
    }

    /**
     * Смены правятся после банкета. Начисление обязано догнать факт, а не
     * лечь поверх старого: иначе один официант удвоит расход банкета.
     */
    public function test_editing_a_shift_adjusts_the_accrual_instead_of_doubling_it(): void
    {
        Sanctum::actingAs($this->owner);

        $waiter = \App\Models\Waiter::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'name' => 'Ержан', 'phone' => '+77010000124', 'status' => 'REGULAR',
            'rate_per_table' => 10000, 'podium_rate' => 0,
        ]);

        $booking = $this->makeBooking(now()->subDays(4)->toDateString(), 9);

        $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $waiter->id, 'tables_assigned' => 1,
        ])->assertStatus(201)->json('data');

        $accrued = fn () => round((float) Transaction::where('reference_id', $booking->id)
            ->where('ledger_event', \App\Support\LedgerEvent::WAITER_ACCRUAL)->sum('amount'), 2);

        $this->assertEqualsWithDelta(10000.0, $accrued(), 0.01);

        // Официант не вышел — начисление должно обнулиться, а не остаться.
        $this->putJson("/api/waiter-shifts/{$shift['id']}", ['attendance' => 'NO_SHOW'])->assertOk();
        $this->assertEqualsWithDelta(0.0, $accrued(), 0.01, 'Неявка не сняла начисление.');

        // Вышел и получил бонус — начисление догоняет факт одной поправкой.
        $this->putJson("/api/waiter-shifts/{$shift['id']}", ['attendance' => 'SHOWED', 'bonus' => 2000])->assertOk();
        $this->assertEqualsWithDelta(12000.0, $accrued(), 0.01);
    }

    /* ---------------------------------------------------------- Выручка --- */

    /** Признанный доход в «Финансах» за период. */
    private function revenueInFinance(string $from, string $to): float
    {
        return (float) Transaction::where('company_id', $this->company->id)
            ->where('type', 'income')->affectingProfit()
            ->whereIn('status', ['APPROVED', 'PAID'])
            ->whereBetween('date', [$from, $to])
            ->sum('amount');
    }

    private function pay(EventBooking $booking, string $type, float $amount): void
    {
        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => $type, 'amount' => $amount, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(201);
    }

    /**
     * Σ выручки банкетов месяца = доход в «Финансах» за тот же месяц,
     * а Σ поступлений = приток в «Движении денег». Две базы, каждая
     * сходится сама с собой.
     */
    public function test_revenue_and_cash_each_reconcile_on_their_own_basis(): void
    {
        Sanctum::actingAs($this->owner);

        $from = now()->startOfMonth()->toDateString();
        $to = now()->endOfMonth()->toDateString();

        $held = $this->makeBooking(now()->startOfMonth()->addDays(1)->toDateString(), 4);
        $held->update(['status' => 'AGREED']);
        $this->pay($held, 'deposit', 100000);
        $this->costs->recogniseRevenue($held->fresh(), $this->owner->id);

        // Счёт: 30 мест × 10 000 ₸.
        $this->assertEqualsWithDelta(300000.0, $this->revenueInFinance($from, $to), 0.01,
            'Выручка банкетов месяца разошлась с доходом в «Финансах».');

        // Деньги пришли только на 100 000 — остальное клиент ещё должен.
        $cash = $this->getJson('/api/reports/cash-flow?preset=month')->assertOk()->json('data');
        $this->assertEqualsWithDelta(100000.0, $cash['total_inflows'], 0.01,
            'Приток в «Движении денег» разошёлся с поступлениями.');
    }

    /**
     * Мероприятие прошло, финальный платёж не внесён: выручка признана
     * целиком, деньги пришли частично, разница обязана сойтись с долгом.
     */
    public function test_unpaid_banquet_leaves_a_debt_equal_to_revenue_minus_cash(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking(now()->subDays(3)->toDateString(), 5);
        $booking->update(['status' => 'AGREED']);
        $this->pay($booking, 'deposit', 120000);

        // Закрытие банкета признаёт выручку и открывает дебиторку.
        $this->putJson("/api/events/{$booking->id}", ['status' => 'COMPLETED'])->assertOk();

        $fresh = $booking->fresh();
        $revenue = round((float) Transaction::where('reference_id', $fresh->id)
            ->where('reference_type', EventBooking::class)
            ->where('ledger_event', LedgerEvent::BANQUET_REVENUE)->sum('amount'), 2);
        $received = $fresh->paidTotal();
        $debt = (float) \App\Models\Debt::where('reference_type', EventBooking::class)
            ->where('reference_id', $fresh->id)->where('type', 'receivable')->sum('amount');

        $this->assertEqualsWithDelta(300000.0, $revenue, 0.01);
        $this->assertEqualsWithDelta(120000.0, $received, 0.01);
        $this->assertEqualsWithDelta($revenue - $received, $debt, 0.01,
            'Дебиторка не равна разнице между признанной выручкой и поступлениями.');
    }

    /**
     * §7.2 ТЗ: задаток не возвращается. Мероприятия не было, поэтому
     * выручки банкета нет, а удержанный задаток — доход датой отмены,
     * а не датой, которой не случилось.
     */
    public function test_cancelled_event_books_the_kept_deposit_on_the_cancellation_date(): void
    {
        Sanctum::actingAs($this->owner);

        // Банкет был назначен на будущее и отменён сегодня.
        $booking = $this->makeBooking(now()->addDays(20)->toDateString(), 6);
        $booking->update(['status' => 'AGREED']);
        $this->pay($booking, 'deposit', 90000);

        $this->putJson("/api/events/{$booking->id}", [
            'status' => 'CANCELLED', 'cancelled_reason' => 'Клиент отказался',
        ])->assertOk();

        $kept = Transaction::where('reference_id', $booking->id)
            ->where('reference_type', EventBooking::class)
            ->where('ledger_event', LedgerEvent::FORFEITED_DEPOSIT)
            ->firstOrFail();

        $this->assertEqualsWithDelta(90000.0, (float) $kept->amount, 0.01);
        $this->assertSame(now()->toDateString(), $kept->date->toDateString(),
            'Доход от удержанного задатка привязан к дате несостоявшегося мероприятия.');

        // Выручки банкета при этом нет: услуга не оказана.
        $this->assertEqualsWithDelta(0.0, (float) Transaction::where('reference_id', $booking->id)
            ->where('ledger_event', LedgerEvent::BANQUET_REVENUE)->sum('amount'), 0.01);
    }

    /**
     * Дата отмены зафиксирована и не двигается.
     *
     * Раньше она бралась из updated_at. Пока признание не перезапускалось,
     * это сходило с рук; но стоит сумме измениться — например, владелец
     * согласовал частичный возврат задатка, — и поправка уходила текущей
     * датой, а не датой отмены. Доход задним числом переезжал из закрытого
     * месяца в открытый.
     */
    public function test_late_correction_stays_in_the_month_of_cancellation(): void
    {
        Sanctum::actingAs($this->owner);

        $booking = $this->makeBooking(now()->addDays(20)->toDateString(), 7);
        $booking->update(['status' => 'AGREED']);
        $this->pay($booking, 'deposit', 90000);

        $this->putJson("/api/events/{$booking->id}", [
            'status' => 'CANCELLED', 'cancelled_reason' => 'Клиент отказался',
        ])->assertOk();

        $cancelledOn = $booking->fresh()->cancelled_at->toDateString();

        // Полтора месяца спустя администратор дописывает комментарий —
        // запись «трогают», и updated_at уезжает на сегодня.
        $this->travel(45)->days();
        $this->putJson("/api/events/{$booking->id}", [
            'comment' => 'Клиент просил перезвонить в следующем сезоне',
        ])->assertOk();
        $this->assertNotSame($cancelledOn, $booking->fresh()->updated_at->toDateString(),
            'Сценарий не воспроизводит проблему: updated_at не сдвинулся.');

        // И тогда же владелец согласовал возврат части задатка.
        $booking->fresh()->payments()->create([
            'company_id' => $this->company->id, 'type' => 'refund', 'amount' => 30000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);
        $this->costs->recogniseRevenue($booking->fresh(), $this->owner->id);

        $rows = Transaction::where('reference_id', $booking->id)
            ->where('reference_type', EventBooking::class)
            ->where('ledger_event', LedgerEvent::FORFEITED_DEPOSIT)
            ->orderBy('id')->get();

        // Поправка на −30 000 ₸ обязана лечь датой отмены, а не сегодняшней.
        $this->assertCount(2, $rows, 'Поправка не была признана.');
        $this->assertEqualsWithDelta(-30000.0, (float) $rows[1]->amount, 0.01);

        foreach ($rows as $row) {
            $this->assertSame($cancelledOn, $row->date->toDateString(),
                'Доход от удержанного задатка ушёл из месяца отмены.');
        }

        $this->assertEqualsWithDelta(60000.0, (float) $rows->sum('amount'), 0.01);
    }
}
