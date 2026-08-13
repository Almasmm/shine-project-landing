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
        // OWNER — владелец сети; ADMIN — администратор ресторана (ведет весь
        // расчет сам, поэтому видит финансы, закупочные цены и маржу).
        $staff = fn (User $u) => in_array($u->role, ['OWNER', 'ADMIN']);

        Gate::define('view-finance', $staff);
        Gate::define('manage-finance', $staff);
        Gate::define('view-inventory', $staff);
        Gate::define('manage-inventory', $staff);
        Gate::define('view-events', $staff);
        Gate::define('manage-events', $staff);
        Gate::define('view-hr', $staff);
        Gate::define('manage-payroll', $staff);
        Gate::define('view-reports', $staff);
        Gate::define('manage-users', fn (User $u) => $u->isOwner());
        Gate::define('manage-restaurants', fn (User $u) => $u->isOwner());
        // Утверждение отчетов банкетов и скидок сверх порога — только владелец.
        Gate::define('approve-reports', fn (User $u) => $u->isOwner());
    }
}
