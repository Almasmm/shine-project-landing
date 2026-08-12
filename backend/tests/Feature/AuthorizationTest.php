<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class AuthorizationTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    public function test_manager_cannot_access_foreign_restaurant_data(): void
    {
        Sanctum::actingAs($this->manager);

        $this->getJson('/api/dashboard/overview?restaurant_id='.$this->otherRestaurant->id)
            ->assertStatus(403);
    }

    public function test_manager_can_access_assigned_restaurant(): void
    {
        Sanctum::actingAs($this->manager);

        $this->getJson('/api/dashboard/overview?restaurant_id='.$this->restaurant->id)
            ->assertOk();
    }

    public function test_warehouse_manager_cannot_access_finance(): void
    {
        Sanctum::actingAs($this->warehouseManager);

        $this->getJson('/api/transactions')->assertStatus(403);
        $this->getJson('/api/reports/pnl')->assertStatus(403);
    }

    public function test_accountant_cannot_manage_users(): void
    {
        Sanctum::actingAs($this->accountant);

        $this->getJson('/api/users')->assertStatus(403);
    }

    public function test_manager_scope_defaults_to_assigned_restaurants(): void
    {
        Sanctum::actingAs($this->manager);

        $response = $this->getJson('/api/dashboard/restaurant-performance')->assertOk();
        $names = collect($response->json('data'))->pluck('name');

        $this->assertTrue($names->contains('Alpha'));
        $this->assertFalse($names->contains('Beta'));
    }
}
