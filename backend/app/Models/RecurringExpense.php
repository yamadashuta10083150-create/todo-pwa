<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Support\Carbon;

class RecurringExpense extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];

    protected function casts(): array
    {
        return ['next_on' => 'date:Y-m-d'];
    }

    public function participants(): BelongsToMany
    {
        return $this->belongsToMany(EventMember::class, 'recurring_expense_participants', 'recurring_expense_id', 'member_id');
    }

    /** 指定した年月の day 日(その月に無い日は月末に丸める。31日設定の2月など) */
    public static function occurrence(int $year, int $month, int $day): Carbon
    {
        $first = Carbon::create($year, $month, 1)->startOfDay();

        return $first->copy()->day(min($day, $first->daysInMonth));
    }

    /** $from 以降で最初に来る day 日 */
    public static function firstOnOrAfter(Carbon $from, int $day): Carbon
    {
        $d = self::occurrence($from->year, $from->month, $day);
        if ($d->lt($from->copy()->startOfDay())) {
            $next = $from->copy()->startOfMonth()->addMonthNoOverflow();
            $d = self::occurrence($next->year, $next->month, $day);
        }

        return $d;
    }

    /** $date の翌月の day 日 */
    public static function following(Carbon $date, int $day): Carbon
    {
        $next = $date->copy()->startOfMonth()->addMonthNoOverflow();

        return self::occurrence($next->year, $next->month, $day);
    }
}
