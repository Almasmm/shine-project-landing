<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ContactMessage extends Model
{
    protected $fillable = ['company_id', 'name', 'phone', 'email', 'message', 'status'];
}
