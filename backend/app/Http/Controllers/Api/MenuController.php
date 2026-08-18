<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\MenuCategory;
use App\Models\MenuItem;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class MenuController extends Controller
{
    use ResolvesRestaurantScope;

    public function categories(Request $request): JsonResponse
    {
        return response()->json([
            'data' => MenuCategory::where('company_id', $request->user()->company_id)->orderBy('sort_order')->get(),
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $ids = $this->restaurantScope($request);

        $items = MenuItem::with(['category:id,name', 'restaurant:id,name', 'recipeItems.product:id,name,unit,avg_price'])
            ->where('company_id', $request->user()->company_id)
            ->where(fn ($q) => $q->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
            ->when($request->query('category_id'), fn ($q, $c) => $q->where('category_id', $c))
            ->when($request->query('search'), fn ($q, $s) => $q->where('name', 'like', "%{$s}%"))
            ->orderBy('name')
            ->paginate(min((int) $request->query('per_page', 20), 100));

        $items->getCollection()->transform(fn (MenuItem $item) => $this->withFoodCost($item));

        return response()->json($items);
    }

    public function show(Request $request, MenuItem $menuItem): JsonResponse
    {
        abort_unless($menuItem->company_id === $request->user()->company_id, 404);
        $menuItem->load(['category:id,name', 'restaurant:id,name', 'recipeItems.product:id,name,unit,avg_price,sku']);

        return response()->json(['data' => $this->withFoodCost($menuItem)]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-inventory');
        $data = $this->validatePayload($request);

        $item = DB::transaction(function () use ($request, $data) {
            $item = MenuItem::create([
                'company_id' => $request->user()->company_id,
                'restaurant_id' => $data['restaurant_id'] ?? null,
                'category_id' => $data['category_id'] ?? null,
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'price' => $data['price'],
                'image' => $data['image'] ?? null,
                'is_active' => $data['is_active'] ?? true,
            ]);

            foreach ($data['recipe'] ?? [] as $row) {
                $item->recipeItems()->create([
                    'product_id' => $row['product_id'],
                    'quantity' => $row['quantity'],
                    'waste_percent' => $row['waste_percent'] ?? 0,
                ]);
            }

            return $item;
        });

        return response()->json(['data' => $this->withFoodCost($item->load('recipeItems.product'))], 201);
    }

    public function update(Request $request, MenuItem $menuItem): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($menuItem->company_id === $request->user()->company_id, 404);
        $data = $this->validatePayload($request);

        DB::transaction(function () use ($menuItem, $data) {
            $menuItem->update([
                'restaurant_id' => $data['restaurant_id'] ?? null,
                'category_id' => $data['category_id'] ?? null,
                'name' => $data['name'],
                'description' => $data['description'] ?? null,
                'price' => $data['price'],
                'image' => $data['image'] ?? $menuItem->image,
                'is_active' => $data['is_active'] ?? $menuItem->is_active,
            ]);

            if (array_key_exists('recipe', $data)) {
                $menuItem->recipeItems()->delete();
                foreach ($data['recipe'] ?? [] as $row) {
                    $menuItem->recipeItems()->create([
                        'product_id' => $row['product_id'],
                        'quantity' => $row['quantity'],
                        'waste_percent' => $row['waste_percent'] ?? 0,
                    ]);
                }
            }
        });

        return response()->json(['data' => $this->withFoodCost($menuItem->fresh(['recipeItems.product', 'category', 'restaurant']))]);
    }

    public function destroy(Request $request, MenuItem $menuItem): JsonResponse
    {
        Gate::authorize('manage-inventory');
        abort_unless($menuItem->company_id === $request->user()->company_id, 404);
        $menuItem->delete();

        return response()->json(['message' => 'Блюдо перемещено в архив.']);
    }

    private function withFoodCost(MenuItem $item): MenuItem
    {
        $foodCost = $item->foodCost();
        $price = (float) $item->price;
        $item->setAttribute('food_cost', round($foodCost, 2));
        $item->setAttribute('gross_profit', round($price - $foodCost, 2));
        $item->setAttribute('food_cost_percent', $price > 0 ? round($foodCost / $price * 100, 1) : 0);
        $item->setAttribute('margin_percent', $price > 0 ? round(($price - $foodCost) / $price * 100, 1) : 0);

        return $item;
    }

    private function validatePayload(Request $request): array
    {
        return $request->validate([
            'restaurant_id' => ['nullable', 'integer', 'exists:restaurants,id'],
            'category_id' => ['nullable', 'integer', 'exists:menu_categories,id'],
            'name' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:1000'],
            'price' => ['required', 'numeric', 'min:0'],
            'image' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
            'recipe' => ['sometimes', 'array'],
            'recipe.*.product_id' => ['required', 'integer', 'exists:inventory_products,id'],
            'recipe.*.quantity' => ['required', 'numeric', 'min:0.0001'],
            // Отход при чистке: закуп считается по грязному весу (ТЗ, Блок 3).
            'recipe.*.waste_percent' => ['nullable', 'numeric', 'min:0', 'max:95'],
        ]);
    }
}
