<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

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

    public function snooze(): HasOne
    {
        return $this->hasOne(Snooze::class);
    }

    public const ACTIONS = ['done', 'snooze5', 'snooze60', 'tomorrow'];

    /** 通知ボタン/アプリ内シートからの操作。完了 or スヌーズ(再通知予約) */
    public function applyAction(string $action): void
    {
        if ($action === 'done') {
            $this->update(['done' => true]);
            $this->rebuildReminders(); // 完了なので予約を全削除(スヌーズ含む)
            return;
        }

        $at = match ($action) {
            'snooze5' => now()->addMinutes(5),
            'snooze60' => now()->addHour(),
            'tomorrow' => now()->timezone(config('app.display_timezone', 'Asia/Tokyo'))->addDay()->setTime(9, 0)->utc(),
        };
        Snooze::updateOrCreate(['todo_id' => $this->id], ['remind_at' => $at, 'sent_at' => null]);
    }

    /** 通知ボタン用の署名。このタスクのこの操作だけを、期限内に限り許可する */
    public static function sign(string $todoId, string $action, int $exp): string
    {
        return hash_hmac('sha256', "$todoId|$action|$exp", (string) config('app.key'));
    }

    /** 通知ペイロード用の {action => sig} */
    public function actionSignatures(int $exp): array
    {
        return collect(self::ACTIONS)->mapWithKeys(fn ($a) => [$a => self::sign($this->id, $a, $exp)])->all();
    }

    /** reminder_offsets と期日から、送信予定(reminders)を作り直す。送信済みは時刻が変わらない限り保持 */
    public function rebuildReminders(): void
    {
        if ($this->done) {
            $this->snooze()->delete();
        }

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
