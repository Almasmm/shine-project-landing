<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AppNotification extends Model
{
    protected $fillable = [
        'company_id', 'user_id', 'type', 'title', 'message', 'entity_type', 'entity_id', 'read_at',
    ];

    protected $casts = ['read_at' => 'datetime'];
}
