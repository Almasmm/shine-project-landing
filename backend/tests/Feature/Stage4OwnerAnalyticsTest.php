<?php

namespace Tests\Feature;

use App\Models\BanquetReport;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use App\Models\InventoryMovement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Stage 4: панель владельца — сводка с флагами убытка, загрузка залов,
 * тренд маржи, конверсия источников, динамика цен ингредиентов.
 */
class Stage4OwnerAnalyticsTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    private function makeBookingWithReport(array $booking = [], array $report = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000009'],
            ['name' => 'Клиент']
        );

        $b = EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->subDays(5)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 40, 'seats' => 40, 'podium_seats' => 0,
            'price_per_seat' => 10000,
            'event_type' => 'WEDDING', 'status' => 'COMPLETED',
            'source' => 'instagram',
        ], $booking));

        BanquetReport::create(array_merge([
            'company_id' => $this->company->id,
            'restaurant_id' => $b->restaurant_id,
            'event_booking_id' => $b->id,
            'revenue_menu' => 400000, 'revenue_total' => 400000,
            'cogs_plan' => 80000, 'staff_cost' => 50000,
            'gross_margin' => 270000, 'net_profit' => 100000,
            'status' => 'APPROVED',
        ], $report));

        return $b;
    }

    public function test_summary_flags_loss_making_restaurant(): void
    {
        $this->makeBookingWithReport();
        // Второй ресторан в минусе.
        $this->makeBookingWithReport(
            ['restaurant_id' => $this->otherRestaurant->id, 'event_space_id' => null],
            ['restaurant_id' => $this->otherRestaurant->id, 'gross_margin' => -50000, 'net_profit' => -120000],
        );

        $data = $this->getJson('/api/owner/summary?preset=30d')->assertOk()->json('data');

        $this->assertSame(2, $data['current']['banquets']);
        $this->assertEqualsWithDelta(800000.0, $data['current']['revenue'], 0.01);
        $this->assertEqualsWithDelta(-20000.0, $data['current']['net'], 0.01);
        $this->assertEqualsWithDelta(10000.0, $data['current']['revenue_per_seat'], 0.01);

        $rows = collect($data['restaurants']);
        $this->assertTrue($rows->firstWhere('name', 'Beta')['is_loss']);
        $this->assertFalse($rows->firstWhere('name', 'Alpha')['is_loss']);
    }

    public function test_hall_utilization_counts_busy_days_and_slots(): void
    {
        // Два банкета в зале в 10-дневном окне: 2 занятых дня, 2 слота из 20.
        $this->makeBookingWithReport(['date' => now()->subDays(3)->toDateString()]);
        $this->makeBookingWithReport(['date' => now()->subDays(4)->toDateString()]);

        $data = $this->getJson('/api/owner/halls?date_from='.now()->subDays(9)->toDateString().'&date_to='.now()->toDateString())
            ->assertOk()->json('data');

        $hall = collect($data['halls'])->firstWhere('hall_id', $this->space->id);
        $this->assertSame(10, $data['days']);
        $this->assertSame(2, $hall['banquets']);
        $this->assertEqualsWithDelta(20.0, $hall['day_utilization'], 0.1);  // 2/10 дней
        $this->assertEqualsWithDelta(10.0, $hall['slot_utilization'], 0.1); // 2/20 слотов
    }

    public function test_margin_trend_groups_by_month(): void
    {
        $this->makeBookingWithReport(['date' => now()->subMonths(2)->startOfMonth()->addDays(10)->toDateString()]);
        $this->makeBookingWithReport(['date' => now()->startOfMonth()->toDateString()]);
        $this->makeBookingWithReport(['date' => now()->startOfMonth()->addDay()->toDateString()]);

        $rows = collect($this->getJson('/api/owner/margin-trend?months=6')->assertOk()->json('data'));

        $current = $rows->firstWhere('month', now()->format('Y-m'));
        $this->assertSame(2, $current['banquets']);
        $this->assertEqualsWithDelta(200000.0, $current['net'], 0.01);
        $this->assertEqualsWithDelta(25.0, $current['net_margin_percent'], 0.1); // 200k/800k
    }

    public function test_lead_sources_show_conversion_not_just_calls(): void
    {
        // Instagram: 1 бронь + 2 потерянных лида; 2gis: 1 лид без брони.
        $this->makeBookingWithReport(); // instagram, COMPLETED
        foreach (range(1, 2) as $i) {
            EventBooking::create([
                'public_id' => EventBooking::generatePublicId(),
                'company_id' => $this->company->id,
                'restaurant_id' => $this->restaurant->id,
                'customer_id' => Customer::first()->id,
                'date' => now()->addDays(5)->toDateString(),
                'start_time' => '17:00:00', 'end_time' => '22:00:00',
                'duration_hours' => 5, 'duration_minutes' => 300,
                'guests' => 30, 'seats' => 30, 'event_type' => 'WEDDING',
                'status' => 'LOST', 'source' => 'instagram',
            ]);
        }
        EventBooking::create([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'customer_id' => Customer::first()->id,
            'date' => now()->addDays(6)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 30, 'seats' => 30, 'event_type' => 'AS',
            'status' => 'NEW', 'source' => '2gis',
        ]);

        $rows = collect($this->getJson('/api/owner/lead-sources?preset=30d')->assertOk()->json('data'));

        $insta = $rows->firstWhere('source', 'instagram');
        $this->assertSame(3, $insta['leads']);
        $this->assertSame(1, $insta['booked']);
        $this->assertSame(2, $insta['lost']);
        $this->assertEqualsWithDelta(33.3, $insta['conversion_percent'], 0.1);
        $this->assertEqualsWithDelta(400000.0, $insta['revenue'], 0.01);

        $gis = $rows->firstWhere('source', '2gis');
        $this->assertSame(0, $gis['booked']);
        $this->assertEqualsWithDelta(0.0, $gis['revenue'], 0.01);
    }

    public function test_ingredient_price_trend_shows_rise_and_margin_impact(): void
    {
        // Приемки: два месяца назад по 5000, в этом месяце по 6000 (+20%).
        foreach ([[2, 5000], [0, 6000]] as [$monthsAgo, $price]) {
            $m = InventoryMovement::create([
                'company_id' => $this->company->id,
                'warehouse_id' => $this->warehouse->id,
                'product_id' => $this->product->id,
                'type' => 'RECEIPT', 'quantity' => 10,
                'unit_cost' => $price, 'total_cost' => 10 * $price,
            ]);
            $m->timestamps = false;
            $m->created_at = now()->subMonths($monthsAgo);
            $m->save();
        }
        // Расход периода: 8 кг выдано на банкеты.
        InventoryMovement::create([
            'company_id' => $this->company->id,
            'warehouse_id' => $this->warehouse->id,
            'product_id' => $this->product->id,
            'type' => 'ISSUE', 'quantity' => -8,
            'unit_cost' => 5500, 'total_cost' => 44000,
        ]);

        $data = $this->getJson('/api/owner/ingredient-prices?date_from='.now()->subMonths(3)->toDateString().'&date_to='.now()->toDateString())
            ->assertOk()->json('data');

        $row = collect($data['rows'])->firstWhere('product_id', $this->product->id);
        $this->assertEqualsWithDelta(20.0, $row['change_percent'], 0.1);
        // Удорожание 1000 ₸/кг × 8 кг расхода = 8000 ₸ удара по марже.
        $this->assertEqualsWithDelta(8000.0, $row['margin_impact'], 0.01);
    }

    public function test_receivables_list_totals_outstanding(): void
    {
        Debt::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'type' => 'receivable', 'counterparty_name' => 'Должник Той',
            'amount' => 500000, 'paid_amount' => 100000,
            'due_date' => now()->subDays(10)->toDateString(), 'status' => 'OVERDUE',
        ]);

        $data = $this->getJson('/api/owner/receivables')->assertOk()->json('data');

        $this->assertEqualsWithDelta(400000.0, $data['total'], 0.01);
        $this->assertSame('Должник Той', $data['rows'][0]['counterparty']);
        $this->assertGreaterThanOrEqual(9, $data['rows'][0]['days_overdue']);
    }
}
