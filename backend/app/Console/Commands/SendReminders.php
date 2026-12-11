<?php

namespace App\Console\Commands;

use App\Models\Reminder;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

class SendReminders extends Command
{
    protected $signature = 'reminders:send';
    protected $description = '期限が来たリマインダーを Web Push で送信する';

    public function handle(): int
    {
        $due = Reminder::whereNull('sent_at')->where('remind_at', '<=', now())->limit(200)->get();
        if ($due->isEmpty()) {
            $this->info('sent=0');
            return self::SUCCESS;
        }

        $webPush = new WebPush(['VAPID' => [
            'subject' => config('services.webpush.subject'),
            'publicKey' => config('services.webpush.public_key'),
            'privateKey' => config('services.webpush.private_key'),
        ]]);

        foreach ($due as $r) {
            $webPush->queueNotification(
                Subscription::create($r->subscription),
                json_encode(['title' => 'リマインダー', 'body' => $r->title, 'id' => $r->id]),
                ['TTL' => 3600],
            );
        }

        $byEndpoint = $due->keyBy('endpoint');
        $sent = 0;
        foreach ($webPush->flush() as $report) {
            $r = $byEndpoint[$report->getEndpoint()] ?? null;
            if (! $r) {
                continue;
            }
            // 成功、または購読が無効(期限切れ)なら再送しない
            if ($report->isSuccess()) {
                $sent++;
                $r->update(['sent_at' => now()]);
            } elseif ($report->isSubscriptionExpired()) {
                $r->delete();
            } else {
                $this->warn("failed {$r->id}: {$report->getReason()}");
            }
        }

        $this->info("sent=$sent");
        return self::SUCCESS;
    }
}
