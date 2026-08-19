<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\EventBooking;
use App\Models\WaitlistEntry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

/**
 * Stage 1: ядро бронирования — сетка 30 минут, буфер между событиями,
 * жизненный цикл через депозит, фазы платежей, оплата за место, скидки.
 */
class Stage1BookingCoreTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function publicPayload(array $overrides = []): array
    {
        return array_merge([
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '18:00',
            'duration' => 3,
            'guests' => 30,
            'event_type' => 'WEDDING',
            'name' => 'Guest Name',
            'phone' => '+77010000001',
            'email' => 'guest@test.kz',
        ], $overrides);
    }

    private function makeBooking(array $overrides = []): EventBooking
    {
        $customer = Customer::firstOrCreate(
            ['company_id' => $this->company->id, 'phone' => '+77770000000'],
            ['name' => 'Client']
        );

        return EventBooking::create(array_merge([
            'public_id' => EventBooking::generatePublicId(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '18:00:00',
            'end_time' => '22:00:00',
            'duration_hours' => 4,
            'duration_minutes' => 240,
            'guests' => 30,
            'seats' => 30,
            'event_type' => 'WEDDING',
            'status' => 'AGREED',
        ], $overrides));
    }

    /* ------------------------------------------------------- Календарь (§5.1) */

    public function test_half_hour_start_is_accepted(): void
    {
        $this->postJson('/api/public/bookings', $this->publicPayload([
            'start_time' => '12:30',
            'duration' => 1.5, // Ас: 12:30–14:00
            'event_type' => 'AS',
        ]))->assertStatus(201);
    }

    public function test_buffer_between_events_is_enforced(): void
    {
        $this->makeBooking([
            'start_time' => '12:00:00', 'end_time' => '15:00:00',
            'duration_hours' => 3, 'duration_minutes' => 180,
            'status' => 'CONFIRMED',
        ]);

        // 15:30 внутри часового технического перерыва после 15:00 — занято.
        $this->postJson('/api/public/bookings', $this->publicPayload([
            'start_time' => '15:30', 'duration' => 2,
        ]))->assertStatus(422)->assertJsonValidationErrors(['start_time']);

        // 16:00 — ровно через час после конца — свободно.
        $this->postJson('/api/public/bookings', $this->publicPayload([
            'start_time' => '16:00', 'duration' => 2,
        ]))->assertStatus(201);
    }

    public function test_availability_grid_starts_at_ten_with_half_hour_steps(): void
    {
        $date = now()->addDays(10)->toDateString();
        $slots = collect($this->getJson("/api/public/restaurants/alpha/availability?date={$date}&duration=2")
            ->assertOk()->json('data'))->pluck('time');

        $this->assertSame('10:00', $slots->first());
        $this->assertTrue($slots->contains('10:30'));
        $this->assertSame('22:00', $slots->last()); // 22:00 + 2ч = 24:00
    }

    public function test_minimum_guests_of_hall_is_enforced(): void
    {
        // Зал рассчитан минимум на 5 гостей (SetsUpCompany).
        $this->postJson('/api/public/bookings', $this->publicPayload(['guests' => 3]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['guests']);
    }

    /* --------------------------------------- Жизненный цикл и депозит (§5.2) */

    public function test_confirmed_cannot_be_set_manually(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking();

        $this->putJson("/api/events/{$booking->id}", ['status' => 'CONFIRMED'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }

    public function test_deposit_confirms_booking_and_creates_cash_transaction(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking();

        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'deposit', 'amount' => 100000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(201);

        $booking->refresh();
        $this->assertSame('CONFIRMED', $booking->status);
        $this->assertDatabaseHas('event_payments', ['event_booking_id' => $booking->id, 'type' => 'deposit', 'method' => 'cash']);
        $this->assertDatabaseHas('transactions', [
            'reference_id' => $booking->id, 'type' => 'income', 'payment_method' => 'cash',
        ]);
    }

    public function test_deposit_is_rejected_when_slot_is_already_taken(): void
    {
        Sanctum::actingAs($this->owner);
        $this->makeBooking(['status' => 'CONFIRMED']); // 18:00–22:00 занято
        $second = $this->makeBooking(['start_time' => '19:00:00', 'end_time' => '21:00:00', 'duration_hours' => 2, 'duration_minutes' => 120]);

        $this->postJson("/api/events/{$second->id}/payments", [
            'type' => 'deposit', 'amount' => 50000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors(['type']);
    }

    public function test_purchasing_payment_requires_confirmed_booking(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(); // AGREED, депозита нет

        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'purchasing', 'amount' => 200000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors(['type']);
    }

    public function test_refund_is_owner_only_and_needs_reason(): void
    {
        $booking = $this->makeBooking(['status' => 'CONFIRMED']);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        // Администратор — нельзя: депозит невозвратный (ст. 338 ГК РК).
        Sanctum::actingAs($this->manager);
        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'refund', 'amount' => 100000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(), 'reason' => 'Клиент передумал',
        ])->assertStatus(422);

        // Владелец с причиной — можно (исключение фиксируется в аудит-логе).
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/events/{$booking->id}/payments", [
            'type' => 'refund', 'amount' => 100000, 'method' => 'cash',
            'account_id' => $this->account->id, 'date' => now()->toDateString(), 'reason' => 'Решение владельца',
        ])->assertStatus(201);
    }

    /* ------------------------------------------- Оплата за место (§5.4, §5.10) */

    public function test_invoice_is_seats_times_price_minus_discount(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking();

        // 36 гостевых мест + подиум 4 = 40 мест × 15 000 = 600 000.
        $data = $this->putJson("/api/events/{$booking->id}", [
            'seats' => 36, 'podium_seats' => 4, 'price_per_seat' => 15000,
            'discount_percent' => 5, 'discount_reason' => 'Постоянный клиент',
        ])->assertOk()->json('data');

        $this->assertSame(40, $data['seats_total']);
        $this->assertEqualsWithDelta(600000.0, $data['base_amount'], 0.01);
        $this->assertEqualsWithDelta(30000.0, $data['discount_value'], 0.01);
        $this->assertEqualsWithDelta(570000.0, $data['invoice_total'], 0.01);
    }

    /**
     * Порога скидки нет (ответ на Н26): размер администратор согласовывает
     * с владельцем устно. Но §13.4 требует, чтобы скидка оставалась
     * отдельной строкой счета с причиной и автором — иначе владелец
     * не увидит, куда уходит маржа.
     */
    public function test_discount_needs_no_approval_but_keeps_reason_and_author(): void
    {
        $booking = $this->makeBooking(['price_per_seat' => 15000]);

        Sanctum::actingAs($this->manager);

        // Скидка без причины не проходит независимо от размера.
        $this->putJson("/api/events/{$booking->id}", ['discount_percent' => 5])
            ->assertStatus(422)->assertJsonValidationErrors(['discount_reason']);

        // Крупная скидка от администратора больше не блокируется.
        $this->putJson("/api/events/{$booking->id}", [
            'discount_percent' => 25, 'discount_reason' => 'Согласовано с владельцем по телефону',
        ])->assertOk();

        $booking->refresh();
        $this->assertEquals(25.0, (float) $booking->discount_percent);
        $this->assertSame('Согласовано с владельцем по телефону', $booking->discount_reason);
        $this->assertSame($this->manager->id, $booking->discount_by);
    }

    public function test_seats_cannot_decrease_after_purchasing_payment(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(['status' => 'CONFIRMED', 'seats' => 40, 'price_per_seat' => 15000]);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'purchasing', 'amount' => 250000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $this->putJson("/api/events/{$booking->id}", ['seats' => 35])
            ->assertStatus(422)->assertJsonValidationErrors(['seats']);

        $this->putJson("/api/events/{$booking->id}", ['seats' => 44])->assertOk();
    }

    public function test_completion_fixes_final_amount_and_opens_receivable(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(['status' => 'CONFIRMED', 'seats' => 40, 'price_per_seat' => 15000]);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $data = $this->putJson("/api/events/{$booking->id}", ['status' => 'COMPLETED'])
            ->assertOk()->json('data');

        // Инвойс 600 000, получено 100 000 — долг клиента 500 000 виден владельцу.
        $this->assertEqualsWithDelta(500000.0, $data['balance'], 0.01);
        $this->assertDatabaseHas('debts', [
            'type' => 'receivable',
            'reference_id' => $booking->id,
            'amount' => 500000,
        ]);
    }

    /* ------------------------------------------------ Отмена и waitlist (§5.2) */

    public function test_cancellation_notifies_about_waitlist_and_keeps_deposit_income(): void
    {
        Sanctum::actingAs($this->owner);
        $booking = $this->makeBooking(['status' => 'CONFIRMED']);
        $booking->payments()->create([
            'company_id' => $this->company->id, 'type' => 'deposit', 'amount' => 100000,
            'method' => 'cash', 'account_id' => $this->account->id, 'date' => now()->toDateString(),
        ]);

        $this->postJson('/api/waitlist', [
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'date' => $booking->date->toDateString(),
            'guests' => 25,
            'name' => 'Waiting Client',
            'phone' => '+77019999999',
        ])->assertStatus(201);

        $this->putJson("/api/events/{$booking->id}", [
            'status' => 'CANCELLED', 'cancelled_reason' => 'Клиент отменил',
        ])->assertOk();

        $this->assertDatabaseHas('app_notifications', ['type' => 'waitlist']);
        $this->assertSame('NOTIFIED', WaitlistEntry::first()->status);
        // Удержанный депозит остается доходом: транзакция не сторнируется (§5.11).
        $this->assertDatabaseHas('event_payments', ['event_booking_id' => $booking->id, 'type' => 'deposit']);
    }
}
