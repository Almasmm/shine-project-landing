<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        RateLimiter::for('api', function (Request $request) {
            return Limit::perMinute(120)->by($request->user()?->id ?: $request->ip());
        });

        RateLimiter::for('public-forms', function (Request $request) {
            return Limit::perMinute(10)->by($request->ip());
        });

        RateLimiter::for('login', function (Request $request) {
            return Limit::perMinute(8)->by($request->ip());
        });

        // Role-based module permissions. Backend is the source of truth.
        Gate::define('view-finance', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'ACCOUNTANT', 'RESTAURANT_MANAGER']));
        Gate::define('manage-finance', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'ACCOUNTANT']));
        Gate::define('view-inventory', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'RESTAURANT_MANAGER', 'WAREHOUSE_MANAGER']));
        Gate::define('manage-inventory', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'RESTAURANT_MANAGER', 'WAREHOUSE_MANAGER']));
        Gate::define('view-events', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'RESTAURANT_MANAGER']));
        Gate::define('manage-events', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'RESTAURANT_MANAGER']));
        Gate::define('view-hr', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'ACCOUNTANT', 'RESTAURANT_MANAGER']));
        Gate::define('manage-payroll', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'ACCOUNTANT']));
        Gate::define('manage-users', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN']));
        Gate::define('manage-restaurants', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN']));
        Gate::define('view-reports', fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN', 'ACCOUNTANT', 'RESTAURANT_MANAGER']));
    }
}
