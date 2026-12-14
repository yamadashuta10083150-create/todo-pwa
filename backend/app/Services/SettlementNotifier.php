<?php

namespace App\Services;

use App\Models\Event;
use App\Models\RecurringExpense;
use Illuminate\Support\Carbon;
use Minishlink\WebPush\Subscription;
use Minishlink\WebPush\WebPush;

class SettlementNotifier
{
    public const HOUR = 9; // 精算日のこの時刻(日本時間)以降に通知する

    /** 精算日が来たイベントへ通知する(cronから)。通知した人数を返す */
    public static function run(): int
    {
        $now = Carbon::now(config('app.display_timezone', 'Asia/Tokyo'));
        if ($now->hour < self::HOUR) {
            return 0;
        }
        $today = Carbon::parse($now->toDateString());
        $n = 0;

        $events = Event::whereNotNull('settle_on')->whereDate('settle_on', '<=', $today->toDateString())
            ->where(fn ($q) => $q->whereNull('settle_notified_on')->orWhereColumn('settle_notified_on', '!=', 'settle_on'))
            ->get();
        foreach ($events as $event) {
            RecurringExpenses::run($event->id); // 当日の定期支出を先に反映する
            $n += self::notify($event, '今日は精算日です');
            if ($event->settle_day) {
                $next = $event->settle_on->copy();
                do {
                    $next = RecurringExpense::following($next, $event->settle_day);
                } while ($next->lte($today));
                $event->update(['settle_on' => $next]);
            } else {
                $event->update(['settle_notified_on' => $event->settle_on]);
            }
        }

        return $n;
    }

    /** 精算に関係する人(払う人・受け取る人)の全端末へ送る。送れた人数を返す */
    public static function notify(Event $event, string $heading): int
    {
        $event->load(['members', 'expenses.participants', 'payments']);
        $transfers = Settlement::transfers($event);
        if (! $transfers) {
            return 0;
        }
        $names = $event->members->pluck('name', 'id');
        $users = \App\Models\User::with('devices')
            ->whereIn('id', $event->members->pluck('user_id')->filter())->get()->keyBy('id');

        $sent = 0;
        foreach ($event->members as $m) {
            $user = $users[$m->user_id] ?? null;
            if (! $user || $user->devices->isEmpty()) {
                continue;
            }
            $lines = [];
            foreach ($transfers as $t) {
                if ($t['from'] === $m->id) {
                    $lines[] = "{$names[$t['to']]}さんに ¥".number_format($t['amount']).' 支払う';
                } elseif ($t['to'] === $m->id) {
                    $lines[] = "{$names[$t['from']]}さんから ¥".number_format($t['amount']).' 受け取る';
                }
            }
            if ($lines && self::send($user->devices, [
                'type' => 'warikan',
                'title' => "{$heading}：{$event->name}",
                'body' => implode("\n", $lines),
                'id' => "settle-{$event->id}",
                'eventId' => $event->id,
            ])) {
                $sent++;
            }
        }

        return $sent;
    }

    private static function send($devices, array $data): bool
    {
        $webPush = new WebPush(['VAPID' => [
            'subject' => config('services.webpush.subject'),
            'publicKey' => config('services.webpush.public_key'),
            'privateKey' => config('services.webpush.private_key'),
        ]]);
        $byEndpoint = $devices->keyBy('endpoint');
        foreach ($devices as $d) {
            $webPush->queueNotification(Subscription::create($d->subscription), json_encode($data, JSON_UNESCAPED_UNICODE), ['TTL' => 86400]);
        }
        $ok = false;
        foreach ($webPush->flush() as $report) {
            if ($report->isSuccess()) {
                $ok = true;
            } elseif ($report->isSubscriptionExpired()) {
                $byEndpoint[$report->getEndpoint()]?->delete();
            }
        }

        return $ok;
    }
}
