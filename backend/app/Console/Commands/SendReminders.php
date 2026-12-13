<?php

namespace App\Console\Commands;

use App\Models\Reminder;
use Illuminate\Console\Command;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

class SendReminders extends Command
{
    protected $signature = 'reminders:send';
    protected $description = '期限が来たリマインダーを、持ち主の全端末へ Web Push で送信する';

    public function handle(): int
    {
        // 6時間以上前に期限が来て送れなかったものは古い通知なので破棄
        Reminder::whereNull('sent_at')->where('remind_at', '<', now()->subHours(6))->update(['sent_at' => now()]);

        $due = Reminder::with('todo.user.devices')
            ->whereNull('sent_at')->where('remind_at', '<=', now())
            ->orderBy('remind_at')->limit(100)->get();
        if ($due->isEmpty()) {
            $this->info('sent=0');
            return self::SUCCESS;
        }

        $webPush = new WebPush(['VAPID' => [
            'subject' => config('services.webpush.subject'),
            'publicKey' => config('services.webpush.public_key'),
            'privateKey' => config('services.webpush.private_key'),
        ]]);

        $sent = 0;
        foreach ($due as $r) {
            $devices = $r->todo->user->devices->keyBy('endpoint');
            if ($devices->isEmpty()) {
                continue; // 端末が登録されるまで保留(6時間まで)
            }

            $payload = json_encode([
                'title' => $r->todo->text,
                'body' => $this->body($r),
                'id' => $r->todo_id,
            ], JSON_UNESCAPED_UNICODE);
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
                    $this->warn("failed todo={$r->todo_id}: {$report->getReason()}");
                }
            }
            if ($ok) {
                $r->update(['sent_at' => now()]);
                $sent++;
            }
        }

        $this->info("sent=$sent");
        return self::SUCCESS;
    }

    private function body(Reminder $r): string
    {
        $due = $r->todo->due_at->copy()->timezone(config('app.display_timezone', 'Asia/Tokyo'))->format('n/j H:i');
        $m = $r->minutes;
        $label = match (true) {
            $m === 0 => '期日です',
            $m % 1440 === 0 => ($m / 1440).'日前',
            $m % 60 === 0 => ($m / 60).'時間前',
            default => $m.'分前',
        };

        return $m === 0 ? "期日 {$due}" : "期日 {$due}（{$label}）";
    }
}
