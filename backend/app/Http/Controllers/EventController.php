<?php

namespace App\Http\Controllers;

use App\Models\Event;
use App\Models\EventMember;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\RecurringExpense;
use App\Services\Settlement;
use App\Services\SettlementNotifier;
use App\Services\RecurringExpenses;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class EventController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        RecurringExpenses::run(); // cron を待たずに、期日が来た定期支出を反映
        $events = Event::whereHas('members', fn ($q) => $q->where('user_id', $request->user()->id))
            ->with(['members', 'expenses.participants', 'recurring.participants', 'payments'])->orderByDesc('created_at')->get();

        return response()->json($events->map(fn (Event $e) => $this->out($e, $request->user()))->values());
    }

    /** 作成(作った人は自動で参加者になる) / 名前の変更 */
    public function upsert(Request $request, string $id): JsonResponse
    {
        $this->assertId($id);
        $data = $request->validate(['name' => ['required', 'string', 'max:100']]);
        $user = $request->user();

        $event = Event::find($id);
        if ($event) {
            abort_unless($this->isMember($event, $user), 403, 'forbidden');
            $event->update(['name' => $data['name']]);
        } else {
            $event = DB::transaction(function () use ($id, $data, $user) {
                $e = Event::create(['id' => $id, 'name' => $data['name'], 'invite_code' => Str::lower(Str::random(12)), 'created_by' => $user->id]);
                $this->addUser($e, $user);

                return $e;
            });
        }

        return response()->json($this->out($this->load($event), $user));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $event = $this->mine($request, $id);
        abort_unless($event->created_by === $request->user()->id, 403, 'only creator');
        $event->delete();

        return response()->json(['ok' => true]);
    }

    /** 招待リンクを開いた人に、参加前にイベント名を見せる */
    public function invite(string $code): JsonResponse
    {
        $event = Event::where('invite_code', $code)->firstOrFail();

        return response()->json(['id' => $event->id, 'name' => $event->name, 'members' => $event->members()->count()]);
    }

    public function join(Request $request): JsonResponse
    {
        $data = $request->validate(['code' => ['required', 'string', 'max:32']]);
        $event = Event::where('invite_code', $data['code'])->firstOrFail();
        if (! $this->isMember($event, $request->user())) {
            $this->addUser($event, $request->user());
        }

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** アプリを使わない人を名前だけで追加 */
    public function addGuest(Request $request, string $id): JsonResponse
    {
        $event = $this->mine($request, $id);
        $data = $request->validate(['name' => ['required', 'string', 'max:50']]);
        abort_if($event->members()->count() >= 30, 422, 'too many members');
        EventMember::create(['event_id' => $event->id, 'user_id' => null, 'name' => $data['name']]);

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** 名前だけの参加者の削除。支出に関わっていれば消せない */
    public function removeMember(Request $request, string $id, int $memberId): JsonResponse
    {
        $event = $this->mine($request, $id);
        $member = EventMember::where('event_id', $event->id)->where('id', $memberId)->firstOrFail();
        abort_unless($member->user_id === null, 422, 'only guests can be removed');
        $used = Expense::where('payer_id', $member->id)->exists()
            || RecurringExpense::where('payer_id', $member->id)->exists()
            || Payment::where('from_id', $member->id)->orWhere('to_id', $member->id)->exists()
            || DB::table('expense_participants')->where('member_id', $member->id)->exists()
            || DB::table('recurring_expense_participants')->where('member_id', $member->id)->exists();
        abort_if($used, 422, 'member is used in expenses');
        $member->delete();

        return response()->json($this->out($this->load($event), $request->user()));
    }

    public function saveExpense(Request $request, string $id, string $expenseId): JsonResponse
    {
        $this->assertId($expenseId);
        $event = $this->mine($request, $id);
        $memberIds = $event->members()->pluck('id')->all();
        $data = $request->validate([
            'title' => ['required', 'string', 'max:100'],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000'],
            'payer_id' => ['required', 'integer', 'in:'.implode(',', $memberIds)],
            'participant_ids' => ['required', 'array', 'min:1', 'max:30'],
            'participant_ids.*' => ['integer', 'distinct', 'in:'.implode(',', $memberIds)],
            'paid_on' => ['nullable', 'date_format:Y-m-d'],
        ]);

        $existing = Expense::find($expenseId);
        abort_if($existing && $existing->event_id !== $event->id, 403, 'forbidden');

        DB::transaction(function () use ($expenseId, $event, $data) {
            $e = Expense::updateOrCreate(['id' => $expenseId], [
                'event_id' => $event->id,
                'payer_id' => $data['payer_id'],
                'title' => $data['title'],
                'amount' => $data['amount'],
                'paid_on' => $data['paid_on'] ?? now()->timezone(config('app.display_timezone', 'Asia/Tokyo'))->toDateString(),
            ]);
            $e->participants()->sync($data['participant_ids']);
        });

        return response()->json($this->out($this->load($event), $request->user()));
    }

    public function deleteExpense(Request $request, string $id, string $expenseId): JsonResponse
    {
        $event = $this->mine($request, $id);
        Expense::where('id', $expenseId)->where('event_id', $event->id)->delete();

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** 毎月の定期支出の登録/編集。次に追加される日(next_on)は、今日以降で最初に来る day 日 */
    public function saveRecurring(Request $request, string $id, string $rid): JsonResponse
    {
        $this->assertId($rid);
        $event = $this->mine($request, $id);
        $memberIds = $event->members()->pluck('id')->all();
        $data = $request->validate([
            'title' => ['required', 'string', 'max:100'],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000'],
            'payer_id' => ['required', 'integer', 'in:'.implode(',', $memberIds)],
            'participant_ids' => ['required', 'array', 'min:1', 'max:30'],
            'participant_ids.*' => ['integer', 'distinct', 'in:'.implode(',', $memberIds)],
            'day' => ['required', 'integer', 'min:1', 'max:31'],
        ]);
        $existing = RecurringExpense::find($rid);
        abort_if($existing && $existing->event_id !== $event->id, 403, 'forbidden');

        DB::transaction(function () use ($rid, $event, $data, $existing) {
            $today = Carbon::parse(Carbon::now(config('app.display_timezone', 'Asia/Tokyo'))->toDateString());
            $r = RecurringExpense::updateOrCreate(['id' => $rid], [
                'event_id' => $event->id,
                'payer_id' => $data['payer_id'],
                'title' => $data['title'],
                'amount' => $data['amount'],
                'day' => $data['day'],
                'next_on' => ($existing && $existing->day === (int) $data['day'])
                    ? $existing->next_on
                    : RecurringExpense::firstOnOrAfter($today, (int) $data['day']),
            ]);
            $r->participants()->sync($data['participant_ids']);
        });
        RecurringExpenses::run($event->id); // 今日が当日ならすぐ追加する

        return response()->json($this->out($this->load($event), $request->user()));
    }

    public function deleteRecurring(Request $request, string $id, string $rid): JsonResponse
    {
        $event = $this->mine($request, $id);
        RecurringExpense::where('id', $rid)->where('event_id', $event->id)->delete();

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** 支払い済みの記録 */
    public function savePayment(Request $request, string $id, string $pid): JsonResponse
    {
        $this->assertId($pid);
        $event = $this->mine($request, $id);
        $memberIds = $event->members()->pluck('id')->all();
        $data = $request->validate([
            'from_id' => ['required', 'integer', 'in:'.implode(',', $memberIds)],
            'to_id' => ['required', 'integer', 'different:from_id', 'in:'.implode(',', $memberIds)],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000'],
        ]);
        // 同じIDの再送は1件のまま(二度押し対策)。記録は書き換えない
        $existing = Payment::find($pid);
        abort_if($existing && $existing->event_id !== $event->id, 403, 'forbidden');
        if (! $existing) {
            Payment::create(['id' => $pid, 'event_id' => $event->id] + $data);
        }

        return response()->json($this->out($this->load($event), $request->user()));
    }

    public function deletePayment(Request $request, string $id, string $pid): JsonResponse
    {
        $event = $this->mine($request, $id);
        Payment::where('id', $pid)->where('event_id', $event->id)->delete();

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** 精算日: none(なし) / once(指定日に1回) / monthly(毎月) */
    public function saveSettleDate(Request $request, string $id): JsonResponse
    {
        $event = $this->mine($request, $id);
        $data = $request->validate([
            'type' => ['required', 'in:none,once,monthly'],
            'date' => ['required_if:type,once', 'nullable', 'date_format:Y-m-d'],
            'day' => ['required_if:type,monthly', 'nullable', 'integer', 'min:1', 'max:31'],
        ]);
        $today = Carbon::parse(Carbon::now(config('app.display_timezone', 'Asia/Tokyo'))->toDateString());
        $event->update(match ($data['type']) {
            'none' => ['settle_on' => null, 'settle_day' => null],
            'once' => ['settle_on' => $data['date'], 'settle_day' => null],
            'monthly' => ['settle_on' => RecurringExpense::firstOnOrAfter($today, (int) $data['day']), 'settle_day' => $data['day']],
        } + ['settle_notified_on' => null]);

        return response()->json($this->out($this->load($event), $request->user()));
    }

    /** 今すぐ催促の通知を送る(1時間に1回まで) */
    public function remind(Request $request, string $id): JsonResponse
    {
        $event = $this->mine($request, $id);
        abort_if($event->last_reminded_at && Carbon::parse($event->last_reminded_at)->gt(now()->subHour()), 429, 'too soon');
        abort_unless(Settlement::transfers($this->load($event)), 422, 'nothing to settle');
        $sent = SettlementNotifier::notify($event, '精算のお願い');
        if ($sent) {
            $event->update(['last_reminded_at' => now()]);
        }

        return response()->json(['sent' => $sent]);
    }

    private function mine(Request $request, string $id): Event
    {
        return Event::where('id', $id)
            ->whereHas('members', fn ($q) => $q->where('user_id', $request->user()->id))
            ->firstOrFail();
    }

    private function isMember(Event $event, User $user): bool
    {
        return $event->members()->where('user_id', $user->id)->exists();
    }

    private function addUser(Event $event, User $user): void
    {
        EventMember::create(['event_id' => $event->id, 'user_id' => $user->id, 'name' => $user->name ?: 'ユーザー']);
    }

    private function load(Event $event): Event
    {
        return $event->fresh(['members', 'expenses.participants', 'recurring.participants', 'payments']);
    }

    private function assertId(string $id): void
    {
        abort_unless(preg_match('/^[A-Za-z0-9-]{1,64}$/', $id), 422, 'invalid id');
    }

    private function out(Event $e, User $me): array
    {
        return [
            'id' => $e->id,
            'name' => $e->name,
            'invite_code' => $e->invite_code,
            'is_owner' => $e->created_by === $me->id,
            'members' => $e->members->map(fn ($m) => [
                'id' => $m->id, 'name' => $m->name, 'is_me' => $m->user_id === $me->id, 'guest' => $m->user_id === null,
            ])->values(),
            'expenses' => $e->expenses->map(fn ($x) => [
                'id' => $x->id,
                'title' => $x->title,
                'amount' => $x->amount,
                'payer_id' => $x->payer_id,
                'participant_ids' => $x->participants->pluck('id')->sort()->values(),
                'paid_on' => $x->paid_on->format('Y-m-d'),
            ])->values(),
            'settle_on' => $e->settle_on?->format('Y-m-d'),
            'settle_day' => $e->settle_day,
            'payments' => $e->payments->map(fn ($p) => [
                'id' => $p->id, 'from_id' => $p->from_id, 'to_id' => $p->to_id, 'amount' => $p->amount,
                'paid_at' => $p->created_at->toIso8601String(),
            ])->values(),
            'recurring' => $e->recurring->map(fn ($r) => [
                'id' => $r->id,
                'title' => $r->title,
                'amount' => $r->amount,
                'payer_id' => $r->payer_id,
                'participant_ids' => $r->participants->pluck('id')->sort()->values(),
                'day' => $r->day,
                'next_on' => $r->next_on->format('Y-m-d'),
            ])->values(),
        ];
    }
}
