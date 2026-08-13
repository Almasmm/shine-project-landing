<?php

namespace Tests\Feature;

use App\Models\CookRate;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\Waiter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Stage 3: официанты и повара — ставка за стол со снапшотом, подиум,
 * явки/неявки и KPI, черный список, ведомость, ставки поваров с историей.
 */
class Stage3StaffTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
        $this->restaurant->update(['seats_per_table' => 12]);
    }

    private function makeWaiter(array $overrides = []): Waiter
    {
        return Waiter::create(array_merge([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Айбек Официант',
            'phone' => '+77070000001',
            'status' => 'REGULAR',
            'rate_per_table' => 8000,
            'podium_rate' => 5000,
        ], $overrides));
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000002'],
            ['name' => 'Клиент']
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

    public function test_shift_payment_snapshots_rate_and_covers_podium(): void
    {
        $waiter = $this->makeWaiter();
        $booking = $this->makeBooking();

        $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $waiter->id, 'tables_assigned' => 1, 'serves_podium' => true,
        ])->assertStatus(201)->json('data');

        // Стол 8000 + подиум 5000.
        $this->assertEqualsWithDelta(13000.0, (float) $shift['payment'], 0.01);

        // Ставка официанта выросла — сыгранная смена не меняется (снапшот).
        $waiter->update(['rate_per_table' => 9999]);
        $this->assertEqualsWithDelta(8000.0, (float) $shift['rate_per_table'], 0.01);

        // Второй подиумный официант запрещен (§5.8).
        $second = $this->makeWaiter(['name' => 'Второй', 'phone' => '+77070000002']);
        $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $second->id, 'serves_podium' => true,
        ])->assertStatus(422);
    }

    public function test_no_show_zeroes_payment_and_feeds_kpi_streak(): void
    {
        $waiter = $this->makeWaiter();

        // Три банкета: явка, явка, неявка (последняя по дате).
        foreach ([[1, 'SHOWED'], [3, 'SHOWED'], [6, 'NO_SHOW']] as [$days, $attendance]) {
            $booking = $this->makeBooking(['date' => now()->addDays($days)->toDateString()]);
            $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
                'waiter_id' => $waiter->id, 'tables_assigned' => 2,
            ])->json('data');
            $this->putJson("/api/waiter-shifts/{$shift['id']}", ['attendance' => $attendance])->assertOk();
        }

        $kpi = collect($this->getJson('/api/waiters')->assertOk()->json('data'))
            ->firstWhere('id', $waiter->id)['kpi'];

        $this->assertSame(2, $kpi['banquets_worked']);
        $this->assertSame(1, $kpi['no_shows']);
        $this->assertEqualsWithDelta(66.7, $kpi['attendance_rate'], 0.1);
        $this->assertSame(0, $kpi['streak']); // неявка обнуляет серию
        $this->assertEqualsWithDelta(2 * 16000.0, $kpi['earned'], 0.01); // неявка не оплачивается

        $this->assertDatabaseHas('audit_logs', ['action' => 'no_show']);
    }

    public function test_bonus_and_penalty_adjust_payment(): void
    {
        $waiter = $this->makeWaiter();
        $booking = $this->makeBooking();

        $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $waiter->id,
        ])->json('data');

        $updated = $this->putJson("/api/waiter-shifts/{$shift['id']}", [
            'attendance' => 'SHOWED', 'bonus' => 3000, 'penalty' => 1000,
        ])->assertOk()->json('data');

        $this->assertEqualsWithDelta(8000 + 3000 - 1000, (float) $updated['payment'], 0.01);
    }

    public function test_blacklisted_waiter_cannot_be_assigned(): void
    {
        $waiter = $this->makeWaiter();
        $booking = $this->makeBooking();

        $this->putJson("/api/waiters/{$waiter->id}", [
            'name' => $waiter->name, 'phone' => $waiter->phone, 'status' => 'BLACKLISTED',
        ])->assertOk();
        $this->assertDatabaseHas('audit_logs', ['action' => 'blacklisted']);

        $this->postJson("/api/events/{$booking->id}/shifts", ['waiter_id' => $waiter->id])
            ->assertStatus(422)->assertJsonValidationErrors(['waiter_id']);
    }

    public function test_monthly_payout_creates_transaction_and_locks_shifts(): void
    {
        $waiter = $this->makeWaiter();
        $booking = $this->makeBooking(['date' => now()->addDays(2)->toDateString()]);
        $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $waiter->id, 'tables_assigned' => 2, 'serves_podium' => true,
        ])->json('data');
        $this->putJson("/api/waiter-shifts/{$shift['id']}", ['attendance' => 'SHOWED'])->assertOk();

        $month = now()->addDays(2)->format('Y-m');

        // Ведомость видит 21 000 к выплате (2×8000 + 5000).
        $sheet = $this->getJson("/api/waiter-payouts?month={$month}")->assertOk()->json('data');
        $this->assertEqualsWithDelta(21000.0, (float) $sheet['totals']['unpaid'], 0.01);

        $pay = $this->postJson('/api/waiter-payouts/pay', [
            'waiter_id' => $waiter->id, 'month' => $month, 'account_id' => $this->account->id,
        ])->assertStatus(201)->json('data');

        $this->assertEqualsWithDelta(21000.0, $pay['amount'], 0.01);
        $this->assertDatabaseHas('transactions', ['type' => 'expense', 'amount' => 21000, 'counterparty_name' => $waiter->name]);

        // Выплаченная смена заблокирована; платить второй раз нечего.
        $this->putJson("/api/waiter-shifts/{$shift['id']}", ['bonus' => 1])->assertStatus(422);
        $this->postJson('/api/waiter-payouts/pay', [
            'waiter_id' => $waiter->id, 'month' => $month, 'account_id' => $this->account->id,
        ])->assertStatus(422);
    }

    public function test_cook_rate_history_applies_rate_of_banquet_date(): void
    {
        // Ставка меняется во времени — никакого хардкода (§5.9).
        CookRate::create(['company_id' => $this->company->id, 'rate_per_guest' => 150, 'valid_from' => now()->subYear()->toDateString()]);
        CookRate::create(['company_id' => $this->company->id, 'rate_per_guest' => 200, 'valid_from' => now()->subDays(10)->toDateString()]);

        $this->assertEqualsWithDelta(150.0, CookRate::rateFor($this->company->id, $this->restaurant->id, now()->subMonths(2)->toDateString()), 0.01);
        $this->assertEqualsWithDelta(200.0, CookRate::rateFor($this->company->id, $this->restaurant->id, now()->toDateString()), 0.01);

        // Ресторанная ставка перекрывает общую.
        CookRate::create(['company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id, 'rate_per_guest' => 250, 'valid_from' => now()->subDays(5)->toDateString()]);
        $this->assertEqualsWithDelta(250.0, CookRate::rateFor($this->company->id, $this->restaurant->id, now()->toDateString()), 0.01);
    }

    public function test_report_staff_cost_comes_from_shifts_and_cook_rate(): void
    {
        CookRate::create(['company_id' => $this->company->id, 'rate_per_guest' => 200, 'valid_from' => now()->subYear()->toDateString()]);

        $waiter = $this->makeWaiter();
        $booking = $this->makeBooking(); // 36 мест, подиум 4
        $shift = $this->postJson("/api/events/{$booking->id}/shifts", [
            'waiter_id' => $waiter->id, 'tables_assigned' => 3,
        ])->json('data');
        $this->putJson("/api/waiter-shifts/{$shift['id']}", ['attendance' => 'SHOWED'])->assertOk();

        $report = $this->postJson("/api/events/{$booking->id}/report/generate")
            ->assertStatus(201)->json('data');

        // Официанты 3×8000 + повара 36×200 = 24 000 + 7 200.
        $this->assertEqualsWithDelta(31200.0, (float) $report['staff_cost'], 0.01);
    }
}
