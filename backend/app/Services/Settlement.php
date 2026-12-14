<?php

namespace App\Services;

use App\Models\Event;

/** 精算の計算。画面側の src/warikan.js と同じ規則にすること */
class Settlement
{
    /** @return array<int, array{from:int,to:int,amount:int}> 払う人 → 受け取る人 */
    public static function transfers(Event $event): array
    {
        $bal = $event->members->mapWithKeys(fn ($m) => [$m->id => 0])->all();
        foreach ($event->expenses as $x) {
            $ids = $x->participants->pluck('id')->sort()->values();
            if ($ids->isEmpty()) {
                continue;
            }
            $bal[$x->payer_id] += $x->amount;
            $base = intdiv($x->amount, $ids->count());
            $extra = $x->amount - $base * $ids->count(); // 端数はIDの小さい人から1円ずつ
            foreach ($ids as $i => $id) {
                $bal[$id] -= $base + ($i < $extra ? 1 : 0);
            }
        }
        foreach ($event->payments as $p) {
            $bal[$p->from_id] += $p->amount;
            $bal[$p->to_id] -= $p->amount;
        }

        $out = [];
        while (true) {
            $min = null;
            $max = null;
            ksort($bal);
            foreach ($bal as $id => $v) {
                if ($v < 0 && ($min === null || $v < $bal[$min])) {
                    $min = $id;
                }
                if ($v > 0 && ($max === null || $v > $bal[$max])) {
                    $max = $id;
                }
            }
            if ($min === null || $max === null) {
                return $out;
            }
            $amount = min(-$bal[$min], $bal[$max]);
            $out[] = ['from' => $min, 'to' => $max, 'amount' => $amount];
            $bal[$min] += $amount;
            $bal[$max] -= $amount;
        }
    }
}
