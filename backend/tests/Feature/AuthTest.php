<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    public function test_login_returns_token_and_permissions(): void
    {
        $response = $this->postJson('/api/login', [
            'email' => 'owner@test.kz',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonStructure(['token', 'user' => ['id', 'role', 'permissions']])
            ->assertJsonPath('user.role', 'OWNER')
            ->assertJsonPath('user.permissions.manage_users', true);
    }

    public function test_login_rejects_wrong_password(): void
    {
        $this->postJson('/api/login', [
            'email' => 'owner@test.kz',
            'password' => 'wrong',
        ])->assertStatus(422);
    }

    public function test_inactive_user_cannot_login(): void
    {
        $this->owner->update(['is_active' => false]);

        $this->postJson('/api/login', [
            'email' => 'owner@test.kz',
            'password' => 'password',
        ])->assertStatus(422);
    }

    public function test_dashboard_requires_authentication(): void
    {
        $this->getJson('/api/dashboard/overview')->assertStatus(401);
    }
}
