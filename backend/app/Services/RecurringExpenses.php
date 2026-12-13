<?php

namespace App\Services;

use App\Models\Expense;
use App\Models\RecurringExpense;
use Illuminate\Support\Carbon;

class RecurringExpenses
{
    /** 期日が来た定期支出を、支出として追加する。同じ回は二重に追加しない。追加した件数を返す */
    public static function run(?string $eventId = null): int
    {
        $today = Carbon::parse(Carbon::now(config('app.display_timezone', 'Asia/Tokyo'))->toDateString());
        $n = 0;

        $rules = RecurringExpense::with('participants')
            ->when($eventId, fn ($q) => $q->where('event_id', $eventId))
            ->whereDate('next_on', '<=', $today->toDateString())->get();

        foreach ($rules as $rule) {
            // 止まっていた間の分も追いつく(最大12回)
            for ($i = 0; $i < 12 && $rule->next_on->lte($today); $i++) {
                $on = $rule->next_on->copy();
                $expense = Expense::firstOrCreate(['id' => 'r-'.substr(md5($rule->id), 0, 16).'-'.$on->toDateString()], [
                    'event_id' => $rule->event_id,
                    'payer_id' => $rule->payer_id,
                    'title' => $rule->title,
                    'amount' => $rule->amount,
                    'paid_on' => $on->toDateString(),
                ]);
                if ($expense->wasRecentlyCreated) {
                    $expense->participants()->sync($rule->participants->pluck('id')->all());
                    $n++;
                }
                $rule->next_on = RecurringExpense::following($on, $rule->day);
            }
            $rule->save();
        }

        return $n;
    }
}
