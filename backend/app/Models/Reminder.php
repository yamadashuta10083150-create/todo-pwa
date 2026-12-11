<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Reminder extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'subscription' => 'array',
            'remind_at' => 'datetime',
            'sent_at' => 'datetime',
        ];
    }

    public static function hash(string $endpoint): string
    {
        return hash('sha256', $endpoint);
    }
}
