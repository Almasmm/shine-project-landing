<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\EventBooking;
use App\Services\BanquetCostService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * «Обзор» показывает признанную выручку, а не полученные деньги.
 *
 * Раньше здесь суммировались платежи по дате поступления: задаток за
 * сентябрьскую свадьбу попадал в июньскую выручку, а её продукты и
 * персонал — в сентябрьский расход. Одна сторона по кассе, другая по
 * начислению — расхождение было гарантировано.
 */
class DashboardBanquetOverviewTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    private function makeBooking(string $date, string $status = 'AGREED'): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000077'],
            ['name' => 'Клиент банкета']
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
            'guests' => 80, 'seats' => 80, 'podium_seats' => 4,
            'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => $status,
        ]);
    }

    private function pay(EventBooking $booking, string $type, float $amount, ?string $date = null): void
    {
        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => $type, 'amount' => $amount, 'method' => 'cash',
            'account_id' => $this->account->id,
            'date' => $date ?? now()->toDateString(),
            ...($type === 'refund' ? ['reason' => 'Возврат по договорённости'] : []),
        ])->assertStatus(201);
    }

    private function overview(): array
    {
        return $this->getJson('/api/dashboard/overview?restaurant_id='.$this->restaurant->id.'&preset=30d')
            ->assertOk()->json('data.current');
    }

    /**
     * Проведённый банкет даёт выручку на своей дате: 84 места × 10 000 ₸.
     * Полученные деньги на неё не влияют — важна оказанная услуга.
     */
    public function test_revenue_is_recognised_on_the_event_date(): void
    {
        $booking = $this->makeBooking(now()->subDays(3)->toDateString());
        $this->pay($booking, 'deposit', 100000);
        app(BanquetCostService::class)->recogniseRevenue($booking->fresh(), $this->owner->id);

        $overview = $this->overview();

        $this->assertEqualsWithDelta(840000, $overview['revenue'], 0.01);
        $this->assertSame(1, $overview['events']);
        $this->assertSame(80, $overview['guests']);
        $this->assertEqualsWithDelta(0, $overview['prepaid_future'], 0.01);
    }

    /**
     * Деньги за будущий банкет — не выручка. Но и не пропажа: они видны
     * отдельной цифрой, иначе владелец решит, что задатки исчезли.
     */
    public function test_money_for_a_future_banquet_is_prepaid_not_revenue(): void
    {
        $booking = $this->makeBooking(now()->addDays(10)->toDateString());
        $this->pay($booking, 'deposit', 1000000);

        $overview = $this->overview();

        $this->assertEqualsWithDelta(0, $overview['revenue'], 0.01,
            'Задаток за будущее мероприятие попал в выручку периода.');
        $this->assertEqualsWithDelta(1000000, $overview['prepaid_future'], 0.01,
            'Полученные авансом деньги нигде не видны.');
        $this->assertSame(0, $overview['events']);

        // В кассе деньги при этом есть — приток состоялся.
        $cash = $this->getJson('/api/reports/cash-flow?restaurant_id='.$this->restaurant->id.'&preset=30d')
            ->assertOk()->json('data');
        $this->assertEqualsWithDelta(1000000, $cash['total_inflows'], 0.01);
    }

    /** График строится по той же базе, что и показатели. */
    public function test_revenue_series_follows_recognition_too(): void
    {
        $booking = $this->makeBooking(now()->subDays(3)->toDateString(), 'CONFIRMED');
        app(BanquetCostService::class)->recogniseRevenue($booking->fresh(), $this->owner->id);

        $series = $this->getJson('/api/dashboard/revenue?restaurant_id='.$this->restaurant->id.'&preset=30d&group=day')
            ->assertOk()->json('data');

        $this->assertCount(1, $series);
        $this->assertSame(now()->subDays(3)->toDateString(), substr($series[0]['date'], 0, 10));
        $this->assertEqualsWithDelta(840000, $series[0]['revenue'], 0.01);
    }
}
