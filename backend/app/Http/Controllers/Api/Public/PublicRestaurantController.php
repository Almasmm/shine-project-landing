<?php

namespace App\Http\Controllers\Api\Public;

use App\Http\Controllers\Controller;
use App\Models\Restaurant;
use App\Services\AvailabilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicRestaurantController extends Controller
{
    public function index(): JsonResponse
    {
        $restaurants = Restaurant::with(['eventSpaces' => fn ($q) => $q->where('is_active', true)])
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get()
            ->map(fn (Restaurant $r) => [
                ...$this->cardPayload($r),
                'event_spaces' => $r->eventSpaces->map(fn ($s) => [
                    'id' => $s->id,
                    'name' => $s->name,
                    'description' => $s->description,
                    'capacity' => $s->capacity,
                    'minimum_guests' => $s->minimum_guests,
                    'image' => $s->image,
                ]),
            ]);

        return response()->json(['data' => $restaurants]);
    }

    public function show(string $slug): JsonResponse
    {
        $restaurant = Restaurant::where('slug', $slug)->where('is_active', true)->firstOrFail();
        $restaurant->load(['eventSpaces' => fn ($q) => $q->where('is_active', true)]);

        return response()->json(['data' => [
            ...$this->cardPayload($restaurant),
            'description' => $restaurant->description,
            'opening_hours' => $restaurant->opening_hours,
            'event_options' => $restaurant->event_options,
            'gallery' => $restaurant->gallery,
            'chef_name' => $restaurant->chef_name,
            'chef_story' => $restaurant->chef_story,
            'email' => $restaurant->email,
            'event_spaces' => $restaurant->eventSpaces->map(fn ($s) => [
                'id' => $s->id,
                'name' => $s->name,
                'description' => $s->description,
                'capacity' => $s->capacity,
                'minimum_guests' => $s->minimum_guests,
                'image' => $s->image,
            ]),
            'menu' => \App\Models\MenuItem::with('category:id,name,sort_order')
                ->where('restaurant_id', $restaurant->id)
                ->where('is_active', true)
                ->orderBy('name')
                ->get()
                ->groupBy(fn ($i) => $i->category?->name ?? 'Блюда')
                ->map(fn ($items, $category) => [
                    'category' => $category,
                    'sort' => $items->first()->category?->sort_order ?? 99,
                    'items' => $items->map(fn ($i) => [
                        'id' => $i->id,
                        'name' => $i->name,
                        'description' => $i->description,
                        'price' => (float) $i->price,
                        'image' => $i->image,
                    ])->values(),
                ])->sortBy('sort')->values(),
        ]]);
    }

    public function availability(Request $request, string $slug, AvailabilityService $availability): JsonResponse
    {
        $restaurant = Restaurant::where('slug', $slug)->where('is_active', true)->firstOrFail();

        $data = $request->validate([
            'date' => ['required', 'date', 'after_or_equal:today'],
            'duration' => ['required', 'integer', 'min:2', 'max:8'],
            'event_space_id' => ['nullable', 'integer'],
        ]);

        if (! empty($data['event_space_id'])) {
            abort_unless(
                $restaurant->eventSpaces()->where('id', $data['event_space_id'])->exists(),
                422,
                'Указанный зал не принадлежит этому ресторану.'
            );
        }

        return response()->json([
            'data' => $availability->slotsFor(
                $restaurant,
                $data['date'],
                (int) $data['duration'],
                $data['event_space_id'] ?? null,
            ),
        ]);
    }

    private function cardPayload(Restaurant $r): array
    {
        return [
            'id' => $r->id,
            'name' => $r->name,
            'slug' => $r->slug,
            'concept' => $r->concept,
            'cuisine' => $r->cuisine,
            'short_description' => $r->short_description,
            'address' => $r->address,
            'district' => $r->district,
            'phone' => $r->phone,
            'capacity' => $r->capacity,
            'average_check' => (float) $r->average_check,
            'cover_image' => $r->cover_image,
        ];
    }
}
