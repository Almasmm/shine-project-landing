<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\WaitlistEntry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class WaitlistController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $entries = WaitlistEntry::with(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('date'), fn ($q, $d) => $q->whereDate('date', $d))
            ->when($request->query('status'), fn ($q, $s) => $q->where('status', $s), fn ($q) => $q->where('status', 'WAITING'))
            ->orderBy('date')->orderBy('id')
            ->paginate(min((int) $request->query('per_page', 25), 100));

        return response()->json($entries);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-events');

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'event_space_id' => ['nullable', 'integer', 'exists:event_spaces,id'],
            'date' => ['required', 'date', 'after_or_equal:today'],
            'desired_start' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'desired_end' => ['nullable', 'regex:/^\d{2}:\d{2}$/'],
            'guests' => ['required', 'integer', 'min:1', 'max:2000'],
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['required', 'string', 'max:40'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);

        $customer = Customer::firstOrCreate(
            ['company_id' => $request->user()->company_id, 'phone' => $data['phone']],
            ['name' => $data['name']]
        );

        $entry = WaitlistEntry::create([
            'company_id' => $request->user()->company_id,
            'restaurant_id' => $data['restaurant_id'],
            'event_space_id' => $data['event_space_id'] ?? null,
            'customer_id' => $customer->id,
            'date' => $data['date'],
            'desired_start' => isset($data['desired_start']) ? $data['desired_start'].':00' : null,
            'desired_end' => isset($data['desired_end']) ? $data['desired_end'].':00' : null,
            'guests' => $data['guests'],
            'note' => $data['note'] ?? null,
            'status' => 'WAITING',
            'created_by' => $request->user()->id,
        ]);

        return response()->json(['data' => $entry->load(['restaurant:id,name', 'eventSpace:id,name', 'customer:id,name,phone'])], 201);
    }

    public function changeStatus(Request $request, WaitlistEntry $entry): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($entry->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $entry->restaurant_id);

        $data = $request->validate([
            'status' => ['required', 'in:'.implode(',', WaitlistEntry::STATUSES)],
        ]);

        $entry->update(['status' => $data['status']]);

        return response()->json(['data' => $entry->fresh(['restaurant:id,name', 'customer:id,name,phone'])]);
    }
}
