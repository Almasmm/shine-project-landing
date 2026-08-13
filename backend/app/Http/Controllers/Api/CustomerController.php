<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Debt;
use App\Models\EventBooking;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

/**
 * Карточка клиента (§4 Client): контакты, история событий, открытый долг.
 * Долги «знакомых владельца» видны здесь и в панели владельца (§5.3).
 */
class CustomerController extends Controller
{
    use ResolvesRestaurantScope;

    public function show(Request $request, Customer $customer): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($customer->company_id === $request->user()->company_id, 404);
        $ids = $this->restaurantScope($request);

        $bookings = EventBooking::with(['restaurant:id,name', 'eventSpace:id,name', 'payments'])
            ->where('customer_id', $customer->id)
            ->whereIn('restaurant_id', $ids)
            ->orderByDesc('date')
            ->limit(50)
            ->get();

        $debts = Debt::where('company_id', $customer->company_id)
            ->where('type', 'receivable')
            ->where('counterparty_type', Customer::class)
            ->where('counterparty_id', $customer->id)
            ->whereNot('status', 'PAID')
            ->get();

        $completed = $bookings->where('status', 'COMPLETED');

        return response()->json(['data' => [
            'customer' => $customer,
            'stats' => [
                'total_bookings' => $bookings->count(),
                'completed' => $completed->count(),
                'cancelled' => $bookings->where('status', 'CANCELLED')->count(),
                'lifetime_value' => round($completed->sum(fn (EventBooking $b) => $b->paidTotal()), 2),
                'outstanding_debt' => round($debts->sum(fn (Debt $d) => (float) $d->amount - (float) $d->paid_amount), 2),
            ],
            'bookings' => $bookings->map(fn (EventBooking $b) => [
                'id' => $b->id,
                'public_id' => $b->public_id,
                'date' => $b->date->toDateString(),
                'restaurant' => $b->restaurant?->name,
                'hall' => $b->eventSpace?->name,
                'event_type' => $b->event_type,
                'seats_total' => $b->seatsTotal(),
                'status' => $b->status,
                'invoice_total' => $b->invoiceTotal(),
                'paid_total' => $b->paidTotal(),
                'balance' => $b->balance(),
            ])->values(),
            'debts' => $debts->map(fn (Debt $d) => [
                'id' => $d->id,
                'description' => $d->description,
                'outstanding' => round((float) $d->amount - (float) $d->paid_amount, 2),
                'due_date' => $d->due_date,
                'status' => $d->status,
            ])->values(),
        ]]);
    }
}
