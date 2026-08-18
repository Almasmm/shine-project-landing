<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\EventPayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class DashboardBanquetOverviewTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    public function test_overview_uses_banquet_payments_instead_of_frozen_pos_orders(): void
    {
        $customer = Customer::create([
            'company_id' => $this->company->id,
            'name' => 'Клиент банкета',
            'phone' => '+77770000077',
        ]);

        $booking = EventBooking::create([
            'public_id' => 'EV-TEST-0001',
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '17:00:00',
            'end_time' => '22:00:00',
            'duration_hours' => 5,
            'guests' => 80,
            'event_type' => 'WEDDING',
            'status' => 'CONFIRMED',
        ]);

        EventPayment::create([
            'company_id' => $this->company->id,
            'event_booking_id' => $booking->id,
            'type' => 'deposit',
            'amount' => 1_000_000,
            'method' => 'card',
            'account_id' => $this->account->id,
            'date' => now()->toDateString(),
            'created_by' => $this->owner->id,
        ]);
        EventPayment::create([
            'company_id' => $this->company->id,
            'event_booking_id' => $booking->id,
            'type' => 'refund',
            'amount' => 100_000,
            'method' => 'card',
            'account_id' => $this->account->id,
            'date' => now()->toDateString(),
            'created_by' => $this->owner->id,
        ]);

        $overview = $this->getJson('/api/dashboard/overview?restaurant_id='.$this->restaurant->id.'&preset=30d')
            ->assertOk()
            ->json('data.current');

        $this->assertEqualsWithDelta(900_000, $overview['revenue'], 0.01);
        $this->assertSame(1, $overview['events']);
        $this->assertSame(80, $overview['guests']);
        $this->assertEqualsWithDelta(900_000, $overview['average_check'], 0.01);
        $this->assertEqualsWithDelta(100_000, $overview['refunds'], 0.01);

        $series = $this->getJson('/api/dashboard/revenue?restaurant_id='.$this->restaurant->id.'&preset=30d&group=day')
            ->assertOk()
            ->json('data');

        $this->assertCount(1, $series);
        $this->assertEqualsWithDelta(900_000, $series[0]['revenue'], 0.01);
    }
}
