<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Event extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    public function members(): HasMany
    {
        return $this->hasMany(EventMember::class)->orderBy('id');
    }

    public function recurring(): HasMany
    {
        return $this->hasMany(RecurringExpense::class)->orderBy('day')->orderBy('created_at');
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class)->orderByDesc('paid_on')->orderByDesc('created_at');
    }
}
