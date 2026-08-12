<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Media extends Model
{
    protected $table = 'media';

    protected $fillable = [
        'company_id', 'model_type', 'model_id', 'collection', 'path',
        'original_name', 'mime', 'size', 'sort_order',
    ];
}
