<?php

namespace Tests\Feature;

use App\Models\CookRate;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Очередь 1: экраны «Финансы», «Склад» и «Команда» собрали в себя бывшие
 * отдельные страницы. Два эндпоинта этих вкладок падали с 500 — раньше
 * это не бросалось в глаза, потому что страницы почти не открывали.
 */
class Queue1MergedScreensTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    /**
     * Вкладка «Долги» в «Финансах». Сортировка «просроченное наверх» была
     * написана через MySQL-функцию FIELD(), которой нет в SQLite.
     */
    public function test_debts_list_sorts_overdue_first_on_any_database(): void
    {
        Sanctum::actingAs($this->owner);

        foreach ([
            ['CURRENT', now()->addDays(30), 'Поставщик по графику'],
            ['OVERDUE', now()->subDays(10), 'Просроченный долг'],
            ['DUE_SOON', now()->addDays(3), 'Срок на неделе'],
        ] as [$status, $due, $name]) {
            Debt::create([
                'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
                'type' => 'payable', 'counterparty_name' => $name,
                'amount' => 100000, 'paid_amount' => 0,
                'due_date' => $due->toDateString(), 'status' => $status,
            ]);
        }

        $rows = $this->getJson('/api/debts?type=payable')->assertOk()->json('data');

        $this->assertSame(
            ['OVERDUE', 'DUE_SOON', 'CURRENT'],
            array_column($rows, 'status'),
            'Просроченные долги должны идти первыми.'
        );
    }

    /**
     * Таб-кнопки над списком мероприятий: три состояния, которыми
     * оперирует администратор, плюс «все». Раньше был только выпадающий
     * список из восьми статусов.
     */
    public function test_event_tabs_split_upcoming_completed_and_cancelled(): void
    {
        Sanctum::actingAs($this->owner);

        $customer = Customer::create([
            'company_id' => $this->company->id, 'name' => 'Клиент', 'phone' => '+77770000033',
        ]);

        $make = function (string $status, string $date) use ($customer) {
            return EventBooking::create([
                'public_id' => EventBooking::generatePublicId(),
                'company_id' => $this->company->id,
                'restaurant_id' => $this->restaurant->id,
                'event_space_id' => $this->space->id,
                'customer_id' => $customer->id,
                'date' => $date,
                'start_time' => '17:00:00', 'end_time' => '22:00:00',
                'duration_hours' => 5, 'duration_minutes' => 300,
                'guests' => 20, 'seats' => 20,
                'event_type' => 'WEDDING', 'status' => $status,
            ]);
        };

        $future = $make('CONFIRMED', now()->addDays(10)->toDateString());
        $done = $make('COMPLETED', now()->subDays(10)->toDateString());
        $cancelled = $make('CANCELLED', now()->subDays(5)->toDateString());
        $lost = $make('LOST', now()->subDays(6)->toDateString());
        // Подтвержденный, но уже прошедший — не «будущий».
        $past = $make('CONFIRMED', now()->subDays(2)->toDateString());

        $ids = fn (string $scope) => collect(
            $this->getJson('/api/events?scope='.$scope)->assertOk()->json('data')
        )->pluck('id')->sort()->values()->all();

        $this->assertSame([$future->id], $ids('upcoming'));
        $this->assertSame([$done->id], $ids('completed'));
        $this->assertSame(collect([$cancelled->id, $lost->id])->sort()->values()->all(), $ids('cancelled'));
        $this->assertCount(5, $ids(''));
        $this->assertContains($past->id, $ids(''));
    }

    /**
     * Вкладка «Зарплаты» в «Команде»: ставки поваров грузятся вместе с
     * рестораном, но связи на модели не было.
     */
    public function test_cook_rates_load_with_their_restaurant(): void
    {
        Sanctum::actingAs($this->owner);

        CookRate::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'rate_per_guest' => 150, 'valid_from' => now()->subMonth()->toDateString(),
        ]);
        // Ставка может быть общей на сеть — тогда ресторана нет.
        CookRate::create([
            'company_id' => $this->company->id, 'restaurant_id' => null,
            'rate_per_guest' => 120, 'valid_from' => now()->subMonths(2)->toDateString(),
        ]);

        $rows = $this->getJson('/api/cook-rates')->assertOk()->json('data');

        $this->assertCount(2, $rows);
        $this->assertSame($this->restaurant->name, $rows[0]['restaurant']['name']);
        $this->assertNull($rows[1]['restaurant']);
    }
}
