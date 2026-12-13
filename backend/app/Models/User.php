<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class User extends Model
{
    protected $guarded = [];

    public function todos(): HasMany
    {
        return $this->hasMany(Todo::class);
    }

    public function devices(): HasMany
    {
        return $this->hasMany(Device::class);
    }
}
