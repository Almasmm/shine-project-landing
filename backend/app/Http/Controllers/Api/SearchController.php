<?php

namespace App\Http\Controllers\Api;

use App\Concerns\ResolvesRestaurantScope;
use App\Http\Controllers\Controller;
use App\Models\Employee;
use App\Models\EventBooking;
use App\Models\InventoryProduct;
use App\Models\PurchaseOrder;
use App\Models\Restaurant;
use App\Models\Supplier;
use App\Models\Transaction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SearchController extends Controller
{
    use ResolvesRestaurantScope;

    public function __invoke(Request $request): JsonResponse
    {
        $request->validate(['q' => ['required', 'string', 'min:2', 'max:100']]);
        $q = $request->query('q');
        $user = $request->user();
        $companyId = $user->company_id;
        $ids = $this->restaurantScope($request);

        $results = [];

        $results['restaurants'] = Restaurant::where('company_id', $companyId)
            ->whereIn('id', $ids)
            ->where('name', 'like', "%{$q}%")
            ->limit(5)->get(['id', 'name', 'slug', 'cuisine'])->toArray();

        if ($user->can('view-hr')) {
            $results['employees'] = Employee::where('company_id', $companyId)
                ->where(fn ($qq) => $qq->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
                ->where('name', 'like', "%{$q}%")
                ->limit(5)->get(['id', 'name', 'position', 'restaurant_id'])->toArray();
        }

        if ($user->can('view-inventory')) {
            $results['suppliers'] = Supplier::where('company_id', $companyId)
                ->where('name', 'like', "%{$q}%")
                ->limit(5)->get(['id', 'name', 'phone'])->toArray();

            $results['products'] = InventoryProduct::where('company_id', $companyId)
                ->where(fn ($qq) => $qq->where('name', 'like', "%{$q}%")->orWhere('sku', 'like', "%{$q}%"))
                ->limit(5)->get(['id', 'name', 'sku', 'unit'])->toArray();

            $results['purchases'] = PurchaseOrder::where('company_id', $companyId)
                ->where('number', 'like', "%{$q}%")
                ->limit(5)->get(['id', 'number', 'status', 'total'])->toArray();
        }

        if ($user->can('view-finance')) {
            $results['transactions'] = Transaction::where('company_id', $companyId)
                ->where(fn ($qq) => $qq->whereIn('restaurant_id', $ids)->orWhereNull('restaurant_id'))
                ->where(fn ($qq) => $qq->where('description', 'like', "%{$q}%")->orWhere('counterparty_name', 'like', "%{$q}%"))
                ->limit(5)->get(['id', 'type', 'amount', 'date', 'description'])->toArray();
        }

        if ($user->can('view-events')) {
            $results['events'] = EventBooking::with('customer:id,name,phone')
                ->where('company_id', $companyId)
                ->whereIn('restaurant_id', $ids)
                ->where(fn ($qq) => $qq->where('public_id', 'like', "%{$q}%")
                    ->orWhereHas('customer', fn ($c) => $c->where('name', 'like', "%{$q}%")->orWhere('phone', 'like', "%{$q}%")))
                ->limit(5)->get(['id', 'public_id', 'customer_id', 'date', 'status', 'guests'])->toArray();
        }

        return response()->json(['data' => $results]);
    }
}
