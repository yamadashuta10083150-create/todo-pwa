<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Expense extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['paid_on' => 'date:Y-m-d'];
    }

    public function participants(): BelongsToMany
    {
        return $this->belongsToMany(EventMember::class, 'expense_participants', 'expense_id', 'member_id');
    }
}
