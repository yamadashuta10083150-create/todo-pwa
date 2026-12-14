<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Event extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['settle_on' => 'date:Y-m-d', 'settle_notified_on' => 'date:Y-m-d'];
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class)->orderByDesc('created_at');
    }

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
