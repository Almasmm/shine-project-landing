<?php

namespace Tests\Feature;

use App\Models\CookRate;
use App\Models\Debt;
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
