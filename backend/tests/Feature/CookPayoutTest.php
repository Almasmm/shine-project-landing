<?php

namespace Tests\Feature;

use App\Models\CookRate;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\Transaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * §11.5 ТЗ: повара получают сдельно, ставка за одного гостя.
 *
 * Эта сумма считалась только внутри отчета банкета и до расходов сети
 * не доходила — выплачивать поваров было нечем. Тесты держат весь путь:
 * начисление из живых данных → выплата по кассе → расход в финансах.
 */
class CookPayoutTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();

        CookRate::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'rate_per_guest' => 150,
            'valid_from' => now()->subYear()->toDateString(),
        ]);
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000088'],
            ['name' => 'Той Заказчик']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->startOfMonth()->addDays(5)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 30, 'seats' => 30, 'podium_seats' => 4,
            'event_type' => 'WEDDING', 'status' => 'COMPLETED',
        ], $overrides));
    }

    public function test_accrual_counts_seats_with_podium_by_the_rate_of_the_banquet_date(): void
    {
        Sanctum::actingAs($this->owner);
        $this->makeBooking();

        $body = $this->getJson('/api/cook-payouts?month='.now()->format('Y-m'))->assertOk()->json();

        // 34 места (30 + подиум 4) × 150 ₸.
        $this->assertEqualsWithDelta(5100.0, $body['summary']['accrued'], 0.01);
        $this->assertEqualsWithDelta(5100.0, $body['summary']['unpaid'], 0.01);
        $this->assertEqualsWithDelta(0.0, $body['summary']['paid'], 0.01);
        $this->assertSame(34, $body['data'][0]['guests']);
    }

    public function test_payout_moves_cash_while_the_expense_lives_on_the_banquet_date(): void
    {
        Sanctum::actingAs($this->owner);
        $this->makeBooking();
        $this->makeBooking(['guests' => 60, 'seats' => 60, 'podium_seats' => 0, 'event_type' => 'AS']);

        $month = now()->format('Y-m');
        $paid = $this->postJson('/api/cook-payouts/pay', [
            'month' => $month,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
        ])->assertStatus(201)->json('data');

        // (34 + 60) × 150 = 14 100 ₸ одной операцией по кассе.
        $this->assertEqualsWithDelta(14100.0, $paid['amount'], 0.01);
        $this->assertSame(2, $paid['events']);

        $tx = Transaction::find($paid['transaction_id']);
        $this->assertSame('expense', $tx->type);
        $this->assertSame('PAID', $tx->status);
        $this->assertSame('cooks', $tx->category->slug);

        // Выплата двигает деньги, но расходом второй раз не становится:
        // он признан начислением на дату каждого банкета.
        $this->assertSame(\App\Support\LedgerEvent::STAFF_PAYOUT, $tx->ledger_event);
        $this->assertFalse($tx->affects_pnl);
        $this->assertTrue($tx->affects_cash);

        // Расход по поварам в прибыли равен начислению, а не выплате,
        // и стоит датой банкета.
        $accrued = (float) Transaction::where('type', 'expense')->affectingProfit()
            ->whereHas('category', fn ($q) => $q->where('slug', 'cooks'))
            ->sum('amount');
        $this->assertEqualsWithDelta(14100.0, $accrued, 0.01);
    }

    public function test_second_payment_does_not_double_charge_the_same_banquet(): void
    {
        Sanctum::actingAs($this->owner);
        $this->makeBooking();

        $payload = [
            'month' => now()->format('Y-m'),
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
        ];

        $this->postJson('/api/cook-payouts/pay', $payload)->assertStatus(201);
        $this->postJson('/api/cook-payouts/pay', $payload)
            ->assertStatus(422)->assertJsonValidationErrors(['month']);

        // Ни расход, ни деньги не удвоились: по одной строке на каждую сторону.
        $this->assertEqualsWithDelta(
            5100.0,
            (float) Transaction::where('type', 'expense')->affectingProfit()->sum('amount'),
            0.01,
            'Расход по поварам начислен дважды.'
        );
        $this->assertEqualsWithDelta(
            5100.0,
            (float) Transaction::where('type', 'expense')->affectingCash()->sum('amount'),
            0.01,
            'Деньги ушли из кассы дважды.'
        );
    }

    public function test_rate_change_does_not_rewrite_a_closed_month(): void
    {
        Sanctum::actingAs($this->owner);
        $this->makeBooking();

        $this->postJson('/api/cook-payouts/pay', [
            'month' => now()->format('Y-m'),
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
        ])->assertStatus(201);

        // Ставку подняли задним числом — выплаченный банкет не пересчитывается.
        CookRate::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'rate_per_guest' => 400,
            'valid_from' => now()->subMonth()->toDateString(),
        ]);

        $body = $this->getJson('/api/cook-payouts?month='.now()->format('Y-m'))->assertOk()->json();
        $this->assertEqualsWithDelta(5100.0, $body['summary']['paid'], 0.01);
        $this->assertEqualsWithDelta(150.0, $body['data'][0]['rate_per_guest'], 0.01);
    }

    public function test_manager_cannot_pay_cooks_of_another_restaurant(): void
    {
        Sanctum::actingAs($this->manager);

        $this->postJson('/api/cook-payouts/pay', [
            'month' => now()->format('Y-m'),
            'restaurant_id' => $this->otherRestaurant->id,
            'account_id' => $this->account->id,
        ])->assertStatus(403);
    }
}
