<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TransactionCategory extends Model
{
    protected $fillable = ['company_id', 'name', 'slug', 'type', 'cash_flow_section', 'is_system', 'sort_order'];

    protected $casts = ['is_system' => 'boolean'];
}
