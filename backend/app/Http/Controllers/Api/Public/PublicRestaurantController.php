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
                'event_spaces' => $r->eventSpaces->map(fn ($s) => $this->spacePayload($s)),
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
            'event_spaces' => $restaurant->eventSpaces->map(fn ($s) => $this->spacePayload($s)),
            // Банкетные пакеты (§6.1): цена за место и состав дастархана
            // по категориям; отмечено, что приносит клиент.
            'banquet_menus' => \App\Models\BanquetMenu::with(['currentVersion.items.menuItem.category:id,name,sort_order'])
                ->where('restaurant_id', $restaurant->id)
                ->where('is_active', true)
                ->orderBy('sort_order')->orderBy('name')
                ->get()
                ->filter(fn ($m) => $m->currentVersion)
                ->map(fn ($m) => [
                    'id' => $m->id,
                    'name' => $m->name,
                    'description' => $m->description,
                    'price_per_seat' => (float) $m->currentVersion->price_per_seat,
                    'categories' => $m->currentVersion->items
                        ->groupBy(fn ($i) => $i->menuItem?->category?->name ?? 'Блюда')
                        ->map(fn ($items, $category) => [
                            'category' => $category,
                            'sort' => $items->first()->menuItem?->category?->sort_order ?? 99,
                            'items' => $items->map(fn ($i) => [
                                'name' => $i->menuItem?->name,
                                'plates_per_table' => $i->plates_per_table,
                                'provided_by' => $i->provided_by,
                            ])->values(),
                        ])->sortBy('sort')->values(),
                ])->values(),
        ]]);
    }

    public function availability(Request $request, string $slug, AvailabilityService $availability): JsonResponse
    {
        $restaurant = Restaurant::where('slug', $slug)->where('is_active', true)->firstOrFail();

        $data = $request->validate([
            'date' => ['required', 'date', 'after_or_equal:today'],
            // Часы с шагом 0.5: Ас длится 2–3 часа, банкет — до 6–8.
            'duration' => ['required', 'numeric', 'min:1', 'max:8', 'multiple_of:0.5'],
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
                (int) round((float) $data['duration'] * 60),
                $data['event_space_id'] ?? null,
            ),
        ]);
    }

    /**
     * Зал в публичной выдаче. §3 ТЗ: у зала свои границы на поминки (Ас)
     * и на банкет; null во вместимости означает, что зал такие мероприятия
     * не проводит вовсе, и клиент должен видеть это до выбора типа —
     * иначе караоке-зал Absent выглядит подходящим под Ас, а он закрыт.
     *
     * Список и карточка ресторана отдают один и тот же набор полей: две
     * копии этого маппинга уже расходились.
     */
    private function spacePayload(\App\Models\EventSpace $s): array
    {
        return [
            'id' => $s->id,
            'name' => $s->name,
            'description' => $s->description,
            'capacity' => $s->capacity,
            'capacity_memorial' => $s->capacity_memorial,
            'capacity_banquet' => $s->capacity_banquet,
            'min_guests_memorial' => $s->min_guests_memorial,
            'min_guests_banquet' => $s->min_guests_banquet,
            'minimum_guests' => $s->minimum_guests,
            'image' => $s->image,
        ];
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
            // Ссылка 2ГИС по каждому ресторану (§1 ТЗ) — клиенты приходят из 2ГИС.
            'gis_url' => $r->gis_url,
            'capacity' => $r->capacity,
            'average_check' => (float) $r->average_check,
            'cover_image' => $r->cover_image,
        ];
    }
}
