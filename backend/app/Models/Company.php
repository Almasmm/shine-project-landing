<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Company extends Model
{
    protected $fillable = ['name', 'legal_name', 'tax_id', 'phone', 'email', 'address', 'logo_path', 'settings'];

    protected $casts = ['settings' => 'array'];

    public function restaurants(): HasMany
    {
        return $this->hasMany(Restaurant::class);
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }
}
