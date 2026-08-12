<?php

namespace Tests\Feature;

use App\Models\Transaction;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class ExportTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function download(string $url): string
    {
        $response = $this->get($url);
        $response->assertOk();

        return $response->streamedContent();
    }

    public function test_pnl_export_is_utf8_csv_with_bom(): void
    {
        Sanctum::actingAs($this->owner);

        $body = $this->download('/api/exports/pnl?preset=30d');

        // Excel needs the BOM to read Cyrillic; the delimiter must be a semicolon.
        $this->assertStringStartsWith("\xEF\xBB\xBF", $body);
        $this->assertStringContainsString('Чистая прибыль', $body);
        $this->assertStringContainsString(';', explode("\n", $body)[0]);
    }

    public function test_transactions_export_contains_the_ledger_rows(): void
    {
        Sanctum::actingAs($this->owner);

        Transaction::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
            'type' => 'expense',
            'amount' => 12345.67,
            'date' => now()->toDateString(),
            'status' => 'PAID',
            'description' => 'Тестовый расход',
        ]);

        $body = $this->download('/api/exports/transactions?preset=30d');

        $this->assertStringContainsString('Тестовый расход', $body);
        // Decimal separator is a comma so Excel reads it as a number.
        $this->assertStringContainsString('12345,67', $body);
    }

    public function test_export_respects_the_restaurant_scope(): void
    {
        Sanctum::actingAs($this->manager);

        // The manager may only see their own restaurant.
        $this->get('/api/exports/transactions?restaurant_id='.$this->otherRestaurant->id)
            ->assertStatus(403);
    }

    public function test_export_respects_permissions(): void
    {
        Sanctum::actingAs($this->warehouseManager);

        // No finance permission — no finance export, same as the screen.
        $this->get('/api/exports/transactions')->assertStatus(403);

        // Inventory is their job, so that one is allowed.
        $this->get('/api/exports/inventory')->assertOk();
    }

    public function test_unknown_dataset_is_rejected(): void
    {
        Sanctum::actingAs($this->owner);

        $this->get('/api/exports/salaries-of-competitors')->assertStatus(404);
    }

    public function test_formula_injection_is_neutralised(): void
    {
        Sanctum::actingAs($this->owner);

        Transaction::create([
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id,
            'type' => 'expense',
            'amount' => 100,
            'date' => now()->toDateString(),
            'status' => 'PAID',
            'counterparty_name' => '=cmd|calc',
            'description' => 'Инъекция',
        ]);

        $body = $this->download('/api/exports/transactions?preset=30d');

        // Prefixed with an apostrophe, so Excel treats it as text, not a formula.
        $this->assertStringContainsString("'=cmd|calc", $body);
    }
}
