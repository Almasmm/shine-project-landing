<?php

namespace Tests\Feature;

use App\Models\BanquetReport;
use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\EventSpace;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * §3 ТЗ: сеть → ресторан → зал → мероприятие. По каждому залу свой
 * календарь и свой журнал банкетов, поэтому у зала отдельная страница
 * со своей экономикой.
 */
class HallPageTest extends TestCase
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
            ['company_id' => $this->company->id, 'phone' => '+77770000055'],
            ['name' => 'Той Заказчик']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->subDays(3)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 30, 'seats' => 30, 'podium_seats' => 4,
            'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => 'COMPLETED',
        ], $overrides));
    }

    public function test_hall_page_shows_its_own_banquets_and_money(): void
    {
        Sanctum::actingAs($this->owner);

        $mine = $this->makeBooking();
        BanquetReport::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'event_booking_id' => $mine->id, 'revenue_total' => 340000,
            'gross_margin' => 200000, 'net_profit' => 120000, 'status' => 'APPROVED',
        ]);

        // Банкет соседнего зала не должен попасть в цифры этого.
        $other = EventSpace::create([
            'restaurant_id' => $this->restaurant->id, 'name' => 'Второй зал',
            'capacity' => 50, 'capacity_memorial' => 50, 'capacity_banquet' => 50, 'is_active' => true,
        ]);
        $foreign = $this->makeBooking(['event_space_id' => $other->id]);
        BanquetReport::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'event_booking_id' => $foreign->id, 'revenue_total' => 999000,
            'gross_margin' => 900000, 'net_profit' => 800000, 'status' => 'APPROVED',
        ]);

        $data = $this->getJson("/api/halls/{$this->space->id}?preset=30d")->assertOk()->json('data');

        $this->assertSame('Main Hall', $data['hall']['name']);
        $this->assertSame(1, $data['metrics']['banquets']);
        $this->assertSame(34, $data['metrics']['seats_served']);
        $this->assertEqualsWithDelta(340000.0, $data['metrics']['revenue'], 0.01);
        $this->assertEqualsWithDelta(200000.0, $data['metrics']['gross_margin'], 0.01);
        $this->assertEqualsWithDelta(120000.0, $data['metrics']['net_profit'], 0.01);

        // Журнал зала ведет в карточку конкретного банкета.
        $this->assertCount(1, $data['journal']);
        $this->assertSame($mine->id, $data['journal'][0]['id']);
        $this->assertEqualsWithDelta(340000.0, $data['journal'][0]['invoice_total'], 0.01);
    }

    public function test_hall_summary_gives_each_hall_its_nearest_date_and_result(): void
    {
        Sanctum::actingAs($this->owner);

        $this->makeBooking();
        $soon = $this->makeBooking([
            'date' => now()->addDays(4)->toDateString(), 'status' => 'CONFIRMED',
        ]);

        $halls = $this->getJson("/api/restaurants/{$this->restaurant->id}/halls-summary?preset=30d")
            ->assertOk()->json('data.halls');

        $row = collect($halls)->firstWhere('id', $this->space->id);
        $this->assertSame($soon->date->toDateString(), $row['next_event']['date']);
        $this->assertSame(34, $row['next_event']['seats']);
        // Загрузка считается за период, будущий банкет в нее не попадает —
        // он живет в «ближайшей дате».
        $this->assertSame(1, $row['banquets']);
    }

    public function test_manager_cannot_open_a_hall_of_another_restaurant(): void
    {
        $foreignHall = EventSpace::create([
            'restaurant_id' => $this->otherRestaurant->id, 'name' => 'Чужой зал',
            'capacity' => 50, 'capacity_memorial' => 50, 'capacity_banquet' => 50, 'is_active' => true,
        ]);

        Sanctum::actingAs($this->manager);
        $this->getJson("/api/halls/{$foreignHall->id}")->assertStatus(403);
        $this->getJson("/api/restaurants/{$this->otherRestaurant->id}/halls-summary")->assertStatus(403);
    }
}
