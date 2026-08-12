<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Customer extends Model
{
    protected $fillable = ['company_id', 'name', 'phone', 'email', 'notes'];

    public function bookings(): HasMany
    {
        return $this->hasMany(EventBooking::class);
    }
}
