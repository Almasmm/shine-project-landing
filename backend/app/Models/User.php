<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SoftDeletes;

    /**
     * OWNER — владелец сети: всё по всем ресторанам, утверждение отчетов.
     * ADMIN — администратор ресторана: только назначенные рестораны
     * (pivot restaurant_user), видит закупочные цены и маржу.
     */
    public const ROLES = ['OWNER', 'ADMIN'];

    protected $fillable = [
        'company_id', 'name', 'email', 'password', 'role', 'phone', 'position', 'is_active',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_active' => 'boolean',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function restaurants(): BelongsToMany
    {
        return $this->belongsToMany(Restaurant::class);
    }

    public function isOwner(): bool
    {
        return $this->role === 'OWNER';
    }

    public function isAdmin(): bool
    {
        return in_array($this->role, ['OWNER', 'ADMIN']);
    }

    /**
     * Whether the user can see every restaurant of the company.
     * Only the owner: administrators are scoped to their restaurants.
     */
    public function hasCompanyWideAccess(): bool
    {
        return $this->role === 'OWNER';
    }

    /**
     * IDs of restaurants the user is allowed to work with.
     */
    public function allowedRestaurantIds(): array
    {
        if ($this->hasCompanyWideAccess()) {
            return Restaurant::where('company_id', $this->company_id)->pluck('id')->all();
        }

        return $this->restaurants()->pluck('restaurants.id')->all();
    }

    public function canAccessRestaurant(int $restaurantId): bool
    {
        if ($this->hasCompanyWideAccess()) {
            return Restaurant::where('company_id', $this->company_id)->where('id', $restaurantId)->exists();
        }

        return in_array($restaurantId, $this->allowedRestaurantIds());
    }
}
