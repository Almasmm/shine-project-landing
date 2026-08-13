<?php

namespace Tests\Feature;

use App\Models\EventBooking;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Support\SetsUpCompany;
use Tests\TestCase;

class BookingTest extends TestCase
{
    use RefreshDatabase, SetsUpCompany;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpCompany();
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'date' => now()->addDays(10)->toDateString(),
            'start_time' => '18:00',
            'duration' => 3,
            'guests' => 30,
            'event_type' => 'BIRTHDAY',
            'name' => 'Guest Name',
            'phone' => '+77010000001',
            'email' => 'guest@test.kz',
        ], $overrides);
    }

    public function test_public_booking_is_stored(): void
    {
        $this->postJson('/api/public/bookings', $this->payload())
            ->assertStatus(201)
            ->assertJsonStructure(['message', 'data' => ['public_id']]);

        $this->assertDatabaseHas('event_bookings', [
            'restaurant_id' => $this->restaurant->id,
            'guests' => 30,
            'status' => 'NEW',
        ]);
        $this->assertDatabaseHas('customers', ['phone' => '+77010000001']);
        $this->assertDatabaseHas('app_notifications', ['type' => 'new_event']);
    }

    public function test_booking_rejects_past_date(): void
    {
        $this->postJson('/api/public/bookings', $this->payload([
            'date' => now()->subDay()->toDateString(),
        ]))->assertStatus(422)->assertJsonValidationErrors(['date']);
    }

    public function test_booking_rejects_guests_over_space_capacity(): void
    {
        $this->postJson('/api/public/bookings', $this->payload(['guests' => 51]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['guests']);
    }

    public function test_booking_rejects_overlap_with_confirmed_event(): void
    {
        $date = now()->addDays(10)->toDateString();

        EventBooking::create([
            'public_id' => 'EV-TEST-0001',
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => \App\Models\Customer::create(['company_id' => $this->company->id, 'name' => 'X'])->id,
            'date' => $date,
            'start_time' => '18:00:00',
            'end_time' => '22:00:00',
            'duration_hours' => 4,
            'guests' => 20,
            'event_type' => 'BANQUET',
            'status' => 'CONFIRMED',
        ]);

        // 19:00–21:00 overlaps 18:00–22:00 in the same space
        $this->postJson('/api/public/bookings', $this->payload([
            'date' => $date,
            'start_time' => '19:00',
            'duration' => 2,
        ]))->assertStatus(422)->assertJsonValidationErrors(['start_time']);

        // A different space is free
        $this->postJson('/api/public/bookings', $this->payload([
            'date' => $date,
            'start_time' => '19:00',
            'duration' => 2,
            'event_space_id' => null,
            'guests' => 40,
        ]))->assertStatus(422); // whole-restaurant check also sees the confirmed event

        // Same space, non-overlapping window before the event is allowed... 15:00-17:00
        $this->postJson('/api/public/bookings', $this->payload([
            'date' => $date,
            'start_time' => '15:00',
            'duration' => 2,
        ]))->assertStatus(201);
    }

    public function test_availability_marks_conflicting_slots(): void
    {
        $date = now()->addDays(10)->toDateString();

        EventBooking::create([
            'public_id' => 'EV-TEST-0002',
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => \App\Models\Customer::create(['company_id' => $this->company->id, 'name' => 'Y'])->id,
            'date' => $date,
            'start_time' => '18:00:00',
            'end_time' => '22:00:00',
            'duration_hours' => 4,
            'guests' => 20,
            'event_type' => 'BANQUET',
            'status' => 'CONFIRMED',
        ]);

        $response = $this->getJson("/api/public/restaurants/alpha/availability?date={$date}&duration=2&event_space_id={$this->space->id}")
            ->assertOk();

        $slots = collect($response->json('data'))->keyBy('time');
        $this->assertFalse($slots['18:00']['available']);
        $this->assertFalse($slots['20:00']['available']);
        $this->assertFalse($slots['17:00']['available']); // 17-19 overlaps
        $this->assertTrue($slots['15:00']['available']);  // 15-17 free
    }

    public function test_reschedule_of_confirmed_booking_checks_conflicts(): void
    {
        \Laravel\Sanctum\Sanctum::actingAs($this->owner);
        $date = now()->addDays(12)->toDateString();
        $customer = \App\Models\Customer::create(['company_id' => $this->company->id, 'name' => 'Z']);

        $make = fn (string $start, string $end, int $minutes, string $status) => EventBooking::create([
            'public_id' => 'EV-'.uniqid(),
            'company_id' => $this->company->id,
            'restaurant_id' => $this->restaurant->id,
            'event_space_id' => $this->space->id,
            'customer_id' => $customer->id,
            'date' => $date,
            'start_time' => $start,
            'end_time' => $end,
            'duration_hours' => (int) ceil($minutes / 60),
            'duration_minutes' => $minutes,
            'guests' => 15,
            'event_type' => 'BANQUET',
            'status' => $status,
        ]);

        $make('18:00:00', '22:00:00', 240, 'CONFIRMED');
        $confirmed = $make('12:00:00', '14:00:00', 120, 'CONFIRMED');

        // Перенос подтвержденной брони на занятое время — отказ.
        $this->putJson("/api/events/{$confirmed->id}", ['start_time' => '19:00'])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }
}
