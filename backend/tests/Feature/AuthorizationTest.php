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

    public function test_admin_cannot_manage_users(): void
    {
        Sanctum::actingAs($this->manager);

        $this->getJson('/api/users')->assertStatus(403);
    }

    public function test_admin_cannot_manage_restaurants(): void
    {
        Sanctum::actingAs($this->manager);

        $this->postJson('/api/restaurants', ['name' => 'New'])->assertStatus(403);
    }

    public function test_admin_sees_finance_of_own_restaurant(): void
    {
        // По спеке администратор ведет весь расчет сам: финансы,
        // закупочные цены и маржа для него открыты.
        Sanctum::actingAs($this->manager);

        $this->getJson('/api/transactions')->assertOk();
        $this->getJson('/api/reports/pnl')->assertOk();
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
