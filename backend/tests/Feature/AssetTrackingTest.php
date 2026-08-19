<?php

namespace Tests\Feature;

use App\Models\Asset;
use App\Models\AssetStock;
use App\Models\AssetUnit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Две природы учёта имущества (§12.2 ТЗ).
 *
 * Тарелки считаются количеством: «618 шт, бой 7» — осмысленная запись.
 * LED-экран ведётся поштучно: у него инвентарный номер и состояние.
 * Прежняя количественная модель позволяла записать «LED-экран 1 шт,
 * бой 9» — один экран, девять боёв, и он всё ещё на месте.
 */
class AssetTrackingTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
        Sanctum::actingAs($this->owner);
    }

    private function makeAsset(string $tracking, string $name = 'Тарелка'): Asset
    {
        return Asset::create([
            'company_id' => $this->company->id,
            'name' => $name,
            'category' => $tracking === 'unit' ? 'electronics' : 'dishware',
            'tracking' => $tracking,
            'replacement_cost' => $tracking === 'unit' ? 2500000 : 2500,
        ]);
    }

    /** Каталог отвечает на вопрос «сколько всего в сети». */
    public function test_catalogue_sums_stock_across_restaurants(): void
    {
        $asset = $this->makeAsset('bulk', 'Бокал для шампанского');

        foreach ([[$this->restaurant->id, 400], [$this->otherRestaurant->id, 368]] as [$restaurantId, $qty]) {
            AssetStock::create(['asset_id' => $asset->id, 'restaurant_id' => $restaurantId, 'quantity' => $qty]);
        }

        $row = collect($this->getJson('/api/assets')->assertOk()->json('data'))
            ->firstWhere('id', $asset->id);

        $this->assertSame(768, $row['total_quantity'], 'Каталог не сложил остатки по сети.');
        $this->assertCount(2, $row['stocks']);
    }

    /**
     * Бой штучной позиции — смена состояния конкретной единицы, а не
     * уменьшение количества: экран не становится «минус один экран».
     */
    public function test_unit_breakage_changes_condition_instead_of_quantity(): void
    {
        $asset = $this->makeAsset('unit', 'LED-экран 3×2');

        $unit = $this->postJson("/api/assets/{$asset->id}/units", [
            'restaurant_id' => $this->restaurant->id,
            'inventory_number' => 'LED-001',
        ])->assertStatus(201)->json('data');

        $this->postJson("/api/assets/{$asset->id}/breakage", [
            'asset_unit_id' => $unit['id'], 'note' => 'Битый пиксель по краю',
        ])->assertStatus(201);

        $fresh = AssetUnit::findOrFail($unit['id']);
        $this->assertSame('NEEDS_REPAIR', $fresh->condition);

        // Единица никуда не делась — она просто не в строю.
        $row = collect($this->getJson('/api/assets')->assertOk()->json('data'))
            ->firstWhere('id', $asset->id);
        $this->assertSame(1, $row['total_quantity']);
        $this->assertSame(1, $row['total_broken']);
    }

    /** У штучной позиции нельзя списать «6 штук» — надо назвать единицу. */
    public function test_unit_breakage_requires_naming_the_unit(): void
    {
        $asset = $this->makeAsset('unit', 'LED-экран 3×2');

        $this->postJson("/api/assets/{$asset->id}/breakage", ['quantity' => 6])
            ->assertStatus(422)->assertJsonValidationErrors(['asset_unit_id']);
    }

    /** Инвентарный номер уникален в пределах сети. */
    public function test_inventory_number_is_unique(): void
    {
        $asset = $this->makeAsset('unit', 'Радиосистема');

        $payload = ['restaurant_id' => $this->restaurant->id, 'inventory_number' => 'EQ-77'];
        $this->postJson("/api/assets/{$asset->id}/units", $payload)->assertStatus(201);
        $this->postJson("/api/assets/{$asset->id}/units", $payload)
            ->assertStatus(422)->assertJsonValidationErrors(['inventory_number']);
    }

    /** Природы учёта не смешиваются: единицы только у штучных позиций. */
    public function test_bulk_asset_does_not_accept_units(): void
    {
        $asset = $this->makeAsset('bulk');

        $this->postJson("/api/assets/{$asset->id}/units", [
            'restaurant_id' => $this->restaurant->id, 'inventory_number' => 'X-1',
        ])->assertStatus(422)->assertJsonValidationErrors(['asset']);
    }

    /** И наоборот: остаток числом у штучной позиции не выставить. */
    public function test_unit_asset_does_not_accept_bulk_stock(): void
    {
        $asset = $this->makeAsset('unit', 'LED-экран 3×2');

        $this->postJson("/api/assets/{$asset->id}/stock", [
            'restaurant_id' => $this->restaurant->id, 'quantity' => 5,
        ])->assertStatus(422)->assertJsonValidationErrors(['asset']);
    }

    /** Смена природы учёта под накопленными данными превратила бы их в мусор. */
    public function test_tracking_cannot_change_once_there_is_data(): void
    {
        $asset = $this->makeAsset('bulk');
        AssetStock::create([
            'asset_id' => $asset->id, 'restaurant_id' => $this->restaurant->id, 'quantity' => 500,
        ]);

        $this->putJson("/api/assets/{$asset->id}", [
            'name' => $asset->name, 'category' => $asset->category, 'tracking' => 'unit',
        ])->assertStatus(422)->assertJsonValidationErrors(['tracking']);
    }

    /** Износ — факт, который отмечает администратор, а не формула. */
    public function test_condition_is_set_by_hand_and_decommission_is_dated(): void
    {
        $asset = $this->makeAsset('unit', 'LED-экран 3×2');
        $unit = $this->postJson("/api/assets/{$asset->id}/units", [
            'restaurant_id' => $this->restaurant->id, 'inventory_number' => 'LED-002',
        ])->assertStatus(201)->json('data');

        $this->putJson("/api/asset-units/{$unit['id']}", [
            'condition' => 'DECOMMISSIONED', 'note' => 'Матрица не подлежит ремонту',
        ])->assertOk();

        $fresh = AssetUnit::findOrFail($unit['id']);
        $this->assertSame('DECOMMISSIONED', $fresh->condition);
        $this->assertSame(now()->toDateString(), $fresh->decommissioned_at->toDateString());

        // Списанная единица уходит из наличия сети.
        $row = collect($this->getJson('/api/assets')->assertOk()->json('data'))
            ->firstWhere('id', $asset->id);
        $this->assertSame(0, $row['total_quantity']);
    }
}
