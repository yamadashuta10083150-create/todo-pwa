<?php

namespace App\Console\Commands;

use App\Models\Reminder;
use App\Models\Snooze;
use App\Models\Todo;
use Illuminate\Console\Command;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

class SendReminders extends Command
{
    protected $signature = 'reminders:send';
    protected $description = '期限が来たリマインダー/スヌーズを、持ち主の全端末へ Web Push で送信する';

    private ?WebPush $webPush = null;

    public function handle(): int
    {
        // 6時間以上前に期限が来て送れなかったものは古い通知なので破棄
        $stale = now()->subHours(6);
        Reminder::whereNull('sent_at')->where('remind_at', '<', $stale)->update(['sent_at' => now()]);
        Snooze::whereNull('sent_at')->where('remind_at', '<', $stale)->update(['sent_at' => now()]);

        $sent = 0;

        $reminders = Reminder::with('todo.user.devices')
            ->whereNull('sent_at')->where('remind_at', '<=', now())
            ->orderBy('remind_at')->limit(100)->get();
        foreach ($reminders as $r) {
            if ($this->deliver($r->todo, $this->reminderBody($r))) {
                $r->update(['sent_at' => now()]);
                $sent++;
            }
        }

        $snoozes = Snooze::with('todo.user.devices')
            ->whereNull('sent_at')->where('remind_at', '<=', now())
            ->orderBy('remind_at')->limit(100)->get();
        foreach ($snoozes as $s) {
            if ($this->deliver($s->todo, $this->snoozeBody($s->todo))) {
                $s->update(['sent_at' => now()]);
                $sent++;
            }
        }

        $this->info("sent=$sent");
        return self::SUCCESS;
    }

    /** そのタスクの持ち主の全端末へ送る。1台でも成功すれば true */
    private function deliver(Todo $todo, string $body): bool
    {
        $devices = $todo->user->devices->keyBy('endpoint');
        if ($devices->isEmpty() || $todo->done) {
            return false; // 端末が登録されるまで保留(6時間まで)
        }

        $exp = now()->addDays(3)->timestamp;
        $payload = json_encode([
            'title' => $todo->text,
            'body' => $body,
            'id' => $todo->id,
            'exp' => $exp,
            'sigs' => $todo->actionSignatures($exp), // 通知ボタン用の署名
        ], JSON_UNESCAPED_UNICODE);

        $webPush = $this->webPush();
        foreach ($devices as $d) {
            $webPush->queueNotification(Subscription::create($d->subscription), $payload, ['TTL' => 3600]);
        }

        $ok = false;
        foreach ($webPush->flush() as $report) {
            if ($report->isSuccess()) {
                $ok = true;
            } elseif ($report->isSubscriptionExpired()) {
                $devices[$report->getEndpoint()]?->delete();
            } else {
                $this->warn("failed todo={$todo->id}: {$report->getReason()}");
            }
        }

        return $ok;
    }

    private function webPush(): WebPush
    {
        return $this->webPush ??= new WebPush(['VAPID' => [
            'subject' => config('services.webpush.subject'),
            'publicKey' => config('services.webpush.public_key'),
            'privateKey' => config('services.webpush.private_key'),
        ]]);
    }

    private function dueLabel(Todo $todo): ?string
    {
        return $todo->due_at?->copy()->timezone(config('app.display_timezone', 'Asia/Tokyo'))->format('n/j H:i');
    }

    private function reminderBody(Reminder $r): string
    {
        $due = $this->dueLabel($r->todo);
        $m = $r->minutes;
        $label = match (true) {
            $m === 0 => '',
            $m % 1440 === 0 => '（'.($m / 1440).'日前）',
            $m % 60 === 0 => '（'.($m / 60).'時間前）',
            default => "（{$m}分前）",
        };

        return "期日 {$due}{$label}";
    }

    private function snoozeBody(Todo $todo): string
    {
        $due = $this->dueLabel($todo);

        return $due ? "再通知 ／ 期日 {$due}" : '再通知';
    }
}
