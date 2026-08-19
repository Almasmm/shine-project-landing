<?php

namespace Tests\Feature;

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
 * Метрики карточки ресторана обязаны считать то, что обещает подпись.
 *
 * «ФОТ %» показывал одни оклады штата, хотя на банкетной площадке
 * основные затраты на людей — сдельные: официанты по сменам и повара по
 * ставке за гостя. Владелец читал долю как полную и получал ответ не на
 * тот вопрос: у одного ресторана 2,7%, у другого 6,7% при одинаковых
 * ставках — расхождение давали оклады, поделённые на разную выручку.
 */
class RestaurantMetricsTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function expense(string $slug, string $name, float $amount, ?array $recognition = null): void
    {
        $category = TransactionCategory::firstOrCreate(
            ['company_id' => $this->company->id, 'slug' => $slug, 'type' => 'expense'],
            ['name' => $name, 'cash_flow_section' => 'operating']
        );

        Transaction::create([
            ...($recognition ?? LedgerEvent::flags(LedgerEvent::GENERAL)),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
            'category_id' => $category->id,
            'type' => 'expense',
            'status' => 'PAID',
            'amount' => $amount,
            'date' => now()->toDateString(),
            'paid_date' => now()->toDateString(),
        ]);
    }

    /** Выручка периода — платежи по банкету. */
    private function revenue(float $amount): void
    {
        $customer = Customer::create([
            'company_id' => $this->company->id, 'name' => 'Клиент', 'phone' => '+77770000066',
        ]);

        $booking = EventBooking::create([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->subDays(2)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 30, 'seats' => 30, 'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => 'COMPLETED',
        ]);

        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'final', 'amount' => $amount,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        // Выручка — признанная на дате мероприятия, а не полученные деньги.
        $booking->update(['price_per_seat' => null, 'agreed_amount' => $amount]);
        app(\App\Services\BanquetCostService::class)->recogniseRevenue($booking->fresh(), $this->owner->id);
    }

    public function test_payroll_metric_covers_every_person_not_only_salaries(): void
    {
        Sanctum::actingAs($this->owner);

        $this->revenue(1000000);
        $this->expense('payroll', 'Фонд оплаты труда', 100000);
        // Сдельные — начисления на дату банкета, деньгами не двигают.
        $this->expense('waiters', 'Официанты (банкетные)', 60000, LedgerEvent::flags(LedgerEvent::WAITER_ACCRUAL));
        $this->expense('cooks', 'Повара (сдельно)', 40000, LedgerEvent::flags(LedgerEvent::COOK_ACCRUAL));

        $row = $this->getJson('/api/reports/comparison?preset=30d')->assertOk()->json('data.0');

        // 200 000 из 1 000 000 — вся стоимость людей, а не 10% по окладам.
        $this->assertEqualsWithDelta(20.0, $row['payroll_percent'], 0.01,
            'ФОТ посчитан без сдельного персонала.');

        // Разбивка остаётся рядом с цифрой.
        $this->assertEqualsWithDelta(100000.0, $row['payroll_salary'], 0.01);
        $this->assertEqualsWithDelta(100000.0, $row['payroll_piece_rate'], 0.01);
        $this->assertEqualsWithDelta(200000.0, $row['payroll'], 0.01);
    }

    /** Разбивка обязана складываться в общую цифру, иначе она врёт. */
    public function test_payroll_breakdown_adds_up(): void
    {
        Sanctum::actingAs($this->owner);

        $this->revenue(500000);
        $this->expense('payroll', 'Фонд оплаты труда', 70000);
        $this->expense('cooks', 'Повара (сдельно)', 30000, LedgerEvent::flags(LedgerEvent::COOK_ACCRUAL));

        $row = $this->getJson('/api/reports/comparison?preset=30d')->assertOk()->json('data.0');

        $this->assertEqualsWithDelta(
            $row['payroll'],
            $row['payroll_salary'] + $row['payroll_piece_rate'],
            0.01
        );
    }
}
