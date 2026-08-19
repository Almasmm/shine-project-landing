<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\Restaurant;
use App\Models\Warehouse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class RestaurantAdminController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        $ids = $this->restaurantScope($request);

        $restaurants = Restaurant::withCount('eventSpaces')
            // Списку залов для фильтров не нужна отдельная ручка: он тот же,
            // что и в карточке ресторана.
            ->when($request->boolean('with_spaces'), fn ($q) => $q->with('eventSpaces:id,restaurant_id,name'))
            ->where('company_id', $request->user()->company_id)
            ->whereIn('id', $ids)
            ->when($request->query('archived'), fn ($q) => $q->onlyTrashed()->whereIn('id', $ids))
            ->orderBy('sort_order')
            ->get();

        return response()->json(['data' => $restaurants]);
    }

    public function show(Request $request, int $restaurantId): JsonResponse
    {
        $this->assertRestaurantAccess($request, $restaurantId);

        $restaurant = Restaurant::withTrashed()->with('eventSpaces')
            ->where('company_id', $request->user()->company_id)
            ->findOrFail($restaurantId);

        return response()->json(['data' => $restaurant]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $data = $this->validatePayload($request);

        $slug = Str::slug($data['name']);
        $base = $slug;
        $i = 2;
        while (Restaurant::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$base}-{$i}";
            $i++;
        }

        $restaurant = Restaurant::create([
            ...$data,
            'slug' => $slug,
            'company_id' => $request->user()->company_id,
        ]);

        Warehouse::create([
            'company_id' => $restaurant->company_id,
            'restaurant_id' => $restaurant->id,
            'name' => 'Склад — '.$restaurant->name,
            'type' => 'restaurant',
        ]);

        AuditLog::write('created', Restaurant::class, $restaurant->id, null, ['name' => $restaurant->name]);

        return response()->json(['data' => $restaurant], 201);
    }

    public function update(Request $request, int $restaurantId): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $restaurant = Restaurant::withTrashed()
            ->where('company_id', $request->user()->company_id)
            ->findOrFail($restaurantId);

        $data = $this->validatePayload($request);
        $old = $restaurant->only(['name', 'address', 'capacity']);
        $restaurant->update($data);

        AuditLog::write('updated', Restaurant::class, $restaurant->id, $old, $restaurant->only(['name', 'address', 'capacity']));

        return response()->json(['data' => $restaurant->fresh('eventSpaces')]);
    }

    public function archive(Request $request, int $restaurantId): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $restaurant = Restaurant::where('company_id', $request->user()->company_id)->findOrFail($restaurantId);
        $restaurant->update(['is_active' => false]);
        $restaurant->delete();

        AuditLog::write('archived', Restaurant::class, $restaurant->id, null, null);

        return response()->json(['message' => 'Ресторан перемещен в архив.']);
    }

    public function restore(Request $request, int $restaurantId): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $restaurant = Restaurant::onlyTrashed()->where('company_id', $request->user()->company_id)->findOrFail($restaurantId);
        $restaurant->restore();
        $restaurant->update(['is_active' => true]);

        AuditLog::write('restored', Restaurant::class, $restaurant->id, null, null);

        return response()->json(['data' => $restaurant]);
    }

    public function storeEventSpace(Request $request, int $restaurantId): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $restaurant = Restaurant::where('company_id', $request->user()->company_id)->findOrFail($restaurantId);

        $data = $this->validateEventSpace($request);

        // Ключ не прислали вовсе — зал работает под оба типа по общей
        // вместимости. Прислали null — зал под этот тип закрыт.
        foreach (['capacity_memorial', 'capacity_banquet'] as $field) {
            if (! $request->exists($field)) {
                $data[$field] = $data['capacity'];
            }
        }
        $this->assertSpaceLimitsAreSane($data);

        $space = $restaurant->eventSpaces()->create($data);

        return response()->json(['data' => $space], 201);
    }

    public function updateEventSpace(Request $request, int $restaurantId, int $spaceId): JsonResponse
    {
        Gate::authorize('manage-restaurants');
        $restaurant = Restaurant::where('company_id', $request->user()->company_id)->findOrFail($restaurantId);
        $space = $restaurant->eventSpaces()->findOrFail($spaceId);

        $data = $this->validateEventSpace($request);
        $this->assertSpaceLimitsAreSane($data + $space->only([
            'capacity_memorial', 'capacity_banquet', 'min_guests_memorial', 'min_guests_banquet',
        ]));

        $space->update($data);

        return response()->json(['data' => $space]);
    }

    /**
     * §3 ТЗ: у зала свои границы под Ас и под банкет, и обе редактируются
     * из панели. Вместимость null означает «зал не работает под этот тип»,
     * минимум null — «нижней границы нет».
     */
    private function validateEventSpace(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'capacity' => ['required', 'integer', 'min:1'],
            'capacity_memorial' => ['nullable', 'integer', 'min:1'],
            'capacity_banquet' => ['nullable', 'integer', 'min:1'],
            'min_guests_memorial' => ['nullable', 'integer', 'min:1'],
            'min_guests_banquet' => ['nullable', 'integer', 'min:1'],
            'minimum_guests' => ['nullable', 'integer', 'min:0'],
            'tables_count' => ['nullable', 'integer', 'min:1'],
            'image' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
        ]);
    }

    /** Зал, закрытый под оба типа сразу, — это не зал; и минимум не выше потолка. */
    private function assertSpaceLimitsAreSane(array $data): void
    {
        $memorial = $data['capacity_memorial'] ?? null;
        $banquet = $data['capacity_banquet'] ?? null;

        if ($memorial === null && $banquet === null) {
            throw ValidationException::withMessages([
                'capacity_banquet' => 'Укажите вместимость хотя бы под один тип мероприятия — под Ас или под банкет.',
            ]);
        }

        foreach ([
            ['min_guests_memorial', $memorial, 'на поминки (Ас)'],
            ['min_guests_banquet', $banquet, 'на банкет'],
        ] as [$field, $capacity, $what]) {
            $min = $data[$field] ?? null;
            if ($min !== null && $capacity !== null && (int) $min > (int) $capacity) {
                throw ValidationException::withMessages([
                    $field => "Минимум {$what} не может быть больше вместимости {$what} ({$capacity}).",
                ]);
            }
        }
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'concept' => ['nullable', 'string', 'max:180'],
            'cuisine' => ['nullable', 'string', 'max:120'],
            'short_description' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string', 'max:5000'],
            'address' => ['nullable', 'string', 'max:255'],
            'district' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:120'],
            'capacity' => ['nullable', 'integer', 'min:0'],
            'average_check' => ['nullable', 'numeric', 'min:0'],
            'opening_hours' => ['nullable', 'array'],
            'event_options' => ['nullable', 'array'],
            'targets' => ['nullable', 'array'],
            'targets.food_cost' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'targets.payroll' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'targets.net_margin' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'targets.average_check' => ['nullable', 'numeric', 'min:0'],
            'cover_image' => ['nullable', 'string', 'max:500'],
            'gallery' => ['nullable', 'array'],
            'chef_name' => ['nullable', 'string', 'max:120'],
            'chef_story' => ['nullable', 'string', 'max:5000'],
            'is_active' => ['nullable', 'boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ]);
    }
}
