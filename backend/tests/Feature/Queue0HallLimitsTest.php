<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\EventBooking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Очередь 0 — правки, где код расходился с финальным ТЗ:
 *
 * - §3: у зала свои границы под Ас и под банкет, и часть залов один
 *   из типов не принимает вовсе (караоке-зал Absent закрыт под Ас
 *   отсутствием вместимости, а не нулём);
 * - §3: нижняя граница тоже своя для каждого типа — у Qurmet Большого
 *   банкет от 84, а у Ас нижней границы нет;
 * - раздел 17: оплата строго наличными.
 */
class Queue0HallLimitsTest extends TestCase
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
            ['company_id' => $this->company->id, 'phone' => '+77770000077'],
            ['name' => 'Той Заказчик']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '17:00:00', 'end_time' => '22:00:00',
            'duration_hours' => 5, 'duration_minutes' => 300,
            'guests' => 20, 'seats' => 20,
            'event_type' => 'WEDDING', 'status' => 'AGREED',
        ], $overrides));
    }

    /* ------------------------------------------- Зал закрыт под тип (§3) --- */

    public function test_hall_closed_for_a_type_does_not_accept_it(): void
    {
        Sanctum::actingAs($this->owner);

        // Караоке-зал: работает только под банкет, под Ас закрыт.
        $this->space->update(['capacity_memorial' => null, 'capacity_banquet' => 40]);
        $booking = $this->makeBooking();

        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 20, 'event_type' => 'AS',
        ])->assertStatus(422)
            ->assertJsonPath('errors.event_space_id.0', 'Зал «Main Hall» не работает на поминки (Ас).');

        // Тот же зал под банкет — принимает.
        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 20, 'event_type' => 'WEDDING',
        ])->assertOk();
    }

    public function test_closed_hall_reports_no_memorial_capacity_instead_of_zero(): void
    {
        $this->space->update(['capacity_memorial' => null, 'capacity_banquet' => 40]);

        $payload = collect($this->getJson("/api/public/restaurants/{$this->restaurant->slug}")
            ->assertOk()->json('data.event_spaces'))
            ->firstWhere('id', $this->space->id);

        // Именно null: зал не «на 0 человек», он под Ас не работает.
        $this->assertNull($payload['capacity_memorial']);
        $this->assertSame(40, $payload['capacity_banquet']);
        $this->assertNull($this->space->fresh()->capacityFor('AS'));
    }

    /* ------------------------------------- Нижняя граница по типу (§3) ----- */

    public function test_minimum_guests_depend_on_the_event_type(): void
    {
        Sanctum::actingAs($this->owner);

        // Как у Qurmet Большого: банкет от 84, у Ас нижней границы нет.
        $this->space->update([
            'capacity_memorial' => 300, 'capacity_banquet' => 180,
            'min_guests_memorial' => null, 'min_guests_banquet' => 84,
        ]);
        $booking = $this->makeBooking();

        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 40, 'event_type' => 'WEDDING',
        ])->assertStatus(422)
            ->assertJsonPath('errors.guests.0', 'Зал «Main Hall» на банкет рассчитан минимум на 84 гостей.');

        // Те же 40 человек на поминки проходят: нижней границы нет.
        $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id, 'guests' => 40, 'event_type' => 'AS',
        ])->assertOk();
    }

    /* ------------------------------------------ Границы зала из панели ----- */

    public function test_hall_limits_are_editable_from_the_panel(): void
    {
        Sanctum::actingAs($this->owner);

        $space = $this->postJson("/api/restaurants/{$this->restaurant->id}/spaces", [
            'name' => 'Караоке зал',
            'capacity' => 40,
            'capacity_memorial' => null,
            'capacity_banquet' => 40,
            'tables_count' => 4,
        ])->assertStatus(201)->json('data');

        $this->assertNull($space['capacity_memorial']);
        $this->assertSame(40, (int) $space['capacity_banquet']);
    }

    public function test_hall_cannot_be_closed_for_both_event_types(): void
    {
        Sanctum::actingAs($this->owner);

        $this->postJson("/api/restaurants/{$this->restaurant->id}/spaces", [
            'name' => 'Пустой зал',
            'capacity' => 40,
            'capacity_memorial' => null,
            'capacity_banquet' => null,
        ])->assertStatus(422)->assertJsonValidationErrors(['capacity_banquet']);
    }

    public function test_minimum_above_capacity_is_rejected(): void
    {
        Sanctum::actingAs($this->owner);

        $this->postJson("/api/restaurants/{$this->restaurant->id}/spaces", [
            'name' => 'Малый зал',
            'capacity' => 60,
            'capacity_banquet' => 60,
            'min_guests_banquet' => 84,
        ])->assertStatus(422)->assertJsonValidationErrors(['min_guests_banquet']);
    }

    /* ---------------------------------------------- Паритет правила -------- */

    /**
     * Правило «зал под это мероприятие» живет в одном месте и вызывается
     * и из CRM, и из публичной формы. Раньше это были две расходившиеся
     * копии; тест держит их сведенными: одинаковый вход — одинаковый
     * вердикт и одинаковая формулировка.
     */
    public function test_hall_rule_is_identical_in_crm_and_public_form(): void
    {
        // Зал как Qurmet Большой: банкет 84–180, Ас до 300 без нижней границы.
        $this->space->update([
            'capacity' => 300,
            'capacity_memorial' => 300, 'capacity_banquet' => 180,
            'min_guests_memorial' => null, 'min_guests_banquet' => 84,
        ]);

        $cases = [
            ['guests' => 40, 'event_type' => 'WEDDING'],   // ниже банкетного минимума
            ['guests' => 200, 'event_type' => 'WEDDING'],  // выше банкетного потолка
            ['guests' => 40, 'event_type' => 'AS'],        // проходит: у Ас нижней границы нет
            ['guests' => 250, 'event_type' => 'AS'],       // проходит: в потолок Ас укладывается
            ['guests' => 400, 'event_type' => 'AS'],       // выше потолка Ас
        ];

        foreach ($cases as $i => $case) {
            $this->assertSame(
                $this->publicVerdict($case, $i),
                $this->crmVerdict($case),
                "Расхождение CRM и публичной формы: {$case['guests']} гостей, {$case['event_type']}"
            );
        }
    }

    /** Вердикт публичной формы по правилам зала: null — заявка принята. */
    private function publicVerdict(array $case, int $i): ?array
    {
        $response = $this->postJson('/api/public/bookings', [
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            // Каждый кейс на свою дату: принятая заявка не должна мешать следующей.
            'date' => now()->addDays(30 + $i)->toDateString(),
            'start_time' => '18:00', 'duration' => 3,
            'guests' => $case['guests'], 'event_type' => $case['event_type'],
            'name' => 'Гость', 'phone' => '+77010000001', 'email' => 'guest@test.kz',
        ]);

        return $this->hallErrors($response);
    }

    /** Тот же вердикт через карточку брони в CRM. */
    private function crmVerdict(array $case): ?array
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking();

        $response = $this->putJson("/api/events/{$booking->id}", [
            'event_space_id' => $this->space->id,
            'guests' => $case['guests'], 'event_type' => $case['event_type'],
        ]);

        return $this->hallErrors($response);
    }

    /** Ошибки именно про зал; прочая валидация в сравнение не попадает. */
    private function hallErrors($response): ?array
    {
        if ($response->status() !== 422) {
            return null;
        }

        $errors = $response->json('errors') ?? [];
        $hall = array_intersect_key($errors, array_flip(['guests', 'event_space_id']));

        return $hall ?: null;
    }

    /* ------------------------------------------- Только наличные (р. 17) --- */

    public function test_event_payment_accepts_cash_only(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(['price_per_seat' => 10000]);

        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'deposit', 'amount' => 50000, 'method' => 'card',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors(['method']);

        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'deposit', 'amount' => 50000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(201);
    }

    public function test_new_transaction_is_cash_but_legacy_record_stays_editable(): void
    {
        Sanctum::actingAs($this->owner);

        $this->postJson('/api/transactions', [
            'account_id' => $this->account->id, 'type' => 'expense',
            'amount' => 15000, 'date' => now()->toDateString(),
            'payment_method' => 'bank_transfer', 'description' => 'Перевод поставщику',
        ])->assertStatus(422)->assertJsonValidationErrors(['payment_method']);

        // Запись из прошлого осталась с безналичным способом — правка не ломается.
        $legacy = \App\Models\Transaction::create([
            'company_id' => $this->company->id, 'restaurant_id' => $this->restaurant->id,
            'account_id' => $this->account->id, 'type' => 'expense', 'amount' => 15000,
            'date' => now()->toDateString(), 'payment_method' => 'bank_transfer',
            'status' => 'APPROVED', 'description' => 'Историческая операция',
        ]);

        $this->putJson("/api/transactions/{$legacy->id}", [
            'account_id' => $this->account->id, 'type' => 'expense',
            'amount' => 16000, 'date' => now()->toDateString(),
            'payment_method' => 'bank_transfer', 'description' => 'Историческая операция',
        ])->assertOk();
    }
}
