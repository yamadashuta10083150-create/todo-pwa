<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Todo extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'done' => 'boolean',
            'due_at' => 'datetime',
            'reminder_offsets' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reminders(): HasMany
    {
        return $this->hasMany(Reminder::class);
    }

    /** reminder_offsets と期日から、送信予定(reminders)を作り直す。送信済みは時刻が変わらない限り保持 */
    public function rebuildReminders(): void
    {
        $wanted = [];
        if (! $this->done && $this->due_at) {
            foreach (array_unique($this->reminder_offsets ?? []) as $m) {
                $wanted[(int) $m] = $this->due_at->copy()->subMinutes((int) $m);
            }
        }

        $existing = $this->reminders()->get()->keyBy('minutes');
        foreach ($existing as $m => $row) {
            if (! isset($wanted[$m])) {
                $row->delete();
            }
        }
        foreach ($wanted as $m => $at) {
            $row = $existing[$m] ?? null;
            if ($row) {
                if (! $row->remind_at->equalTo($at)) {
                    $at->isFuture()
                        ? $row->update(['remind_at' => $at, 'sent_at' => null])
                        : $row->delete();
                }
            } elseif ($at->isFuture()) {
                $this->reminders()->create(['minutes' => $m, 'remind_at' => $at]);
            }
        }
    }
}
