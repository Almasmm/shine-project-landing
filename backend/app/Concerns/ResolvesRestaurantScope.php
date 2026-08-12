<?php

namespace App\Concerns;

use Illuminate\Http\Request;

/**
 * Turns the optional ?restaurant_id= query param into a validated list of
 * restaurant IDs the authenticated user may access. Prevents cross-restaurant
 * data access by manual URL manipulation.
 */
trait ResolvesRestaurantScope
{
    protected function restaurantScope(Request $request): array
    {
        $user = $request->user();

        // Warehouse managers work with every warehouse of the company,
        // so inventory-related listings must not be cut to assigned restaurants.
        $allowed = $user->role === 'WAREHOUSE_MANAGER'
            ? \App\Models\Restaurant::where('company_id', $user->company_id)->pluck('id')->all()
            : $user->allowedRestaurantIds();

        $requested = $request->query('restaurant_id');

        if ($requested !== null && $requested !== '' && $requested !== 'all') {
            $requested = (int) $requested;
            abort_unless(in_array($requested, $allowed), 403, 'Нет доступа к данным этого ресторана.');

            return [$requested];
        }

        return $allowed;
    }

    protected function assertRestaurantAccess(Request $request, ?int $restaurantId): void
    {
        if ($restaurantId === null) {
            abort_unless($request->user()->hasCompanyWideAccess(), 403, 'Нет доступа к общим данным компании.');

            return;
        }

        abort_unless($request->user()->canAccessRestaurant($restaurantId), 403, 'Нет доступа к данным этого ресторана.');
    }
}
