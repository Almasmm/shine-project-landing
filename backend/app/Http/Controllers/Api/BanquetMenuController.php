<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\BanquetMenu;
use App\Models\BanquetMenuVersion;
use App\Models\MenuItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Банкетные меню (§4 Menu): пакет «цена за место», состав по блюдам,
 * версионирование. Изменение цены или состава = новая версия; старые
 * версии неизменяемы — история завершенных банкетов не дрейфует.
 */
class BanquetMenuController extends Controller
{
    use ResolvesRestaurantScope;

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('view-events');
        $ids = $this->restaurantScope($request);

        $menus = BanquetMenu::with(['currentVersion.items.menuItem:id,name,category_id', 'restaurant:id,name'])
            ->where('company_id', $request->user()->company_id)
            ->whereIn('restaurant_id', $ids)
            ->when($request->query('active'), fn ($q) => $q->where('is_active', true))
            ->orderBy('restaurant_id')->orderBy('sort_order')->orderBy('name')
            ->get();

        return response()->json(['data' => $menus]);
    }

    public function show(Request $request, BanquetMenu $banquetMenu): JsonResponse
    {
        Gate::authorize('view-events');
        abort_unless($banquetMenu->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $banquetMenu->restaurant_id);

        return response()->json(['data' => $banquetMenu->load([
            'restaurant:id,name',
            'versions.items.menuItem:id,name,price,category_id',
        ])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-events');

        $data = $request->validate([
            'restaurant_id' => ['required', 'integer', 'exists:restaurants,id'],
            'name' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'price_per_seat' => ['required', 'numeric', 'min:0'],
            'valid_from' => ['nullable', 'date'],
            'valid_to' => ['nullable', 'date', 'after_or_equal:valid_from'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.menu_item_id' => ['required', 'integer', 'exists:menu_items,id'],
            'items.*.plates_per_table' => ['nullable', 'integer', 'min:1', 'max:10'],
            'items.*.podium_plates' => ['nullable', 'integer', 'min:0', 'max:10'],
            'items.*.provided_by' => ['nullable', 'in:restaurant,client'],
        ]);

        $this->assertRestaurantAccess($request, (int) $data['restaurant_id']);
        $this->assertDishesBelongToCompany($request, $data['items']);

        $menu = DB::transaction(function () use ($request, $data) {
            $menu = BanquetMenu::create([
                'company_id' => $request->user()->company_id,
                'restaurant_id' => $data['restaurant_id'],
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'is_active' => true,
            ]);

            $this->createVersion($menu, 1, $data, $request->user()->id);

            return $menu;
        });

        AuditLog::write('created', BanquetMenu::class, $menu->id, null, ['name' => $menu->name, 'price' => $data['price_per_seat']]);

        return response()->json(['data' => $menu->load('currentVersion.items.menuItem:id,name')], 201);
    }

    /** Новая версия: цена/состав меняются только так (§4 Menu). */
    public function storeVersion(Request $request, BanquetMenu $banquetMenu): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($banquetMenu->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $banquetMenu->restaurant_id);

        $data = $request->validate([
            'price_per_seat' => ['required', 'numeric', 'min:0'],
            'valid_from' => ['nullable', 'date'],
            'valid_to' => ['nullable', 'date', 'after_or_equal:valid_from'],
            'note' => ['nullable', 'string', 'max:300'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.menu_item_id' => ['required', 'integer', 'exists:menu_items,id'],
            'items.*.plates_per_table' => ['nullable', 'integer', 'min:1', 'max:10'],
            'items.*.podium_plates' => ['nullable', 'integer', 'min:0', 'max:10'],
            'items.*.provided_by' => ['nullable', 'in:restaurant,client'],
        ]);

        $this->assertDishesBelongToCompany($request, $data['items']);

        $version = DB::transaction(function () use ($request, $banquetMenu, $data) {
            $last = $banquetMenu->versions()->lockForUpdate()->orderByDesc('version')->first();
            $banquetMenu->versions()->update(['is_current' => false, 'valid_to' => $data['valid_from'] ?? now()->toDateString()]);

            return $this->createVersion($banquetMenu, ($last?->version ?? 0) + 1, $data, $request->user()->id);
        });

        AuditLog::write('version_created', BanquetMenu::class, $banquetMenu->id, null, [
            'version' => $version->version, 'price_per_seat' => $data['price_per_seat'],
        ]);

        return response()->json(['data' => $version->load('items.menuItem:id,name')], 201);
    }

    /** Имя/описание/активность — без версии; цена и состав здесь запрещены. */
    public function update(Request $request, BanquetMenu $banquetMenu): JsonResponse
    {
        Gate::authorize('manage-events');
        abort_unless($banquetMenu->company_id === $request->user()->company_id, 404);
        $this->assertRestaurantAccess($request, $banquetMenu->restaurant_id);

        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:500'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ]);

        $banquetMenu->update($data);

        return response()->json(['data' => $banquetMenu->fresh('currentVersion.items.menuItem:id,name')]);
    }

    private function createVersion(BanquetMenu $menu, int $number, array $data, int $userId): BanquetMenuVersion
    {
        $version = $menu->versions()->create([
            'version' => $number,
            'price_per_seat' => $data['price_per_seat'],
            'valid_from' => $data['valid_from'] ?? now()->toDateString(),
            'valid_to' => $data['valid_to'] ?? null,
            'note' => $data['note'] ?? null,
            'is_current' => true,
            'created_by' => $userId,
        ]);

        foreach (array_values($data['items']) as $i => $row) {
            $version->items()->create([
                'menu_item_id' => $row['menu_item_id'],
                'plates_per_table' => $row['plates_per_table'] ?? 2,
                'podium_plates' => $row['podium_plates'] ?? 1,
                'provided_by' => $row['provided_by'] ?? 'restaurant',
                'sort_order' => $i,
            ]);
        }

        return $version;
    }

    private function assertDishesBelongToCompany(Request $request, array $items): void
    {
        $count = MenuItem::where('company_id', $request->user()->company_id)
            ->whereIn('id', collect($items)->pluck('menu_item_id'))
            ->count();

        if ($count !== count($items)) {
            throw ValidationException::withMessages(['items' => 'Часть блюд не принадлежит компании.']);
        }
    }
}
