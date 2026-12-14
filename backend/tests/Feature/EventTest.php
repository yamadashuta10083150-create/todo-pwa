<?php

namespace Tests\Feature;

use App\Models\Event;
use App\Models\Expense;
use App\Services\Settlement;
use App\Services\SettlementNotifier;
use App\Models\RecurringExpense;
use App\Services\RecurringExpenses;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class EventTest extends TestCase
{
    use RefreshDatabase;

    private $privateKey;

    protected function setUp(): void
    {
        parent::setUp();
        config(['services.firebase.project_id' => 'demo-proj']);
        $res = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($res, $this->privateKey);
        $d = openssl_pkey_get_details($res);
        $b64 = fn ($s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
        Http::fake(['*' => Http::response(['keys' => [[
            'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => 'k1',
            'n' => $b64($d['rsa']['n']), 'e' => $b64($d['rsa']['e']),
        ]]])]);
    }

    private function as(string $uid, string $name)
    {
        $jwt = JWT::encode([
            'iss' => 'https://securetoken.google.com/demo-proj', 'aud' => 'demo-proj',
            'sub' => $uid, 'name' => $name, 'iat' => time() - 5, 'exp' => time() + 3600,
        ], $this->privateKey, 'RS256', 'k1');

        return $this->withHeader('Authorization', 'Bearer '.$jwt);
    }

    public function test_create_join_and_isolation(): void
    {
        $r = $this->as('a', 'Alice')->putJson('/api/events/e1', ['name' => '旅行'])->assertOk()
            ->assertJsonPath('name', '旅行')->assertJsonPath('is_owner', true)
            ->assertJsonCount(1, 'members')->assertJsonPath('members.0.name', 'Alice')->assertJsonPath('members.0.is_me', true);
        $code = $r->json('invite_code');

        $this->as('b', 'Bob')->getJson('/api/events')->assertOk()->assertJsonCount(0);
        $this->as('b', 'Bob')->putJson('/api/events/e1', ['name' => 'hack'])->assertStatus(403);
        $this->as('b', 'Bob')->deleteJson('/api/events/e1')->assertStatus(404);

        $this->as('b', 'Bob')->getJson("/api/events/invite/$code")->assertOk()->assertJsonPath('name', '旅行')->assertJsonPath('members', 1);
        $this->as('b', 'Bob')->getJson('/api/events/invite/nope')->assertStatus(404);
        $this->as('b', 'Bob')->postJson('/api/events/join', ['code' => $code])->assertOk()->assertJsonCount(2, 'members');
        $this->as('b', 'Bob')->postJson('/api/events/join', ['code' => $code])->assertOk()->assertJsonCount(2, 'members'); // 二重参加なし

        $this->as('b', 'Bob')->getJson('/api/events')->assertJsonCount(1);
        $this->as('b', 'Bob')->deleteJson('/api/events/e1')->assertStatus(403); // 作成者のみ
        $this->as('a', 'Alice')->deleteJson('/api/events/e1')->assertOk();
        $this->as('b', 'Bob')->getJson('/api/events')->assertJsonCount(0);
    }

    public function test_expenses_validation_and_guests(): void
    {
        $e = $this->as('a', 'Alice')->putJson('/api/events/e1', ['name' => '飲み会'])->json();
        $alice = $e['members'][0]['id'];
        $e = $this->as('a', 'Alice')->postJson('/api/events/e1/members', ['name' => 'ゲスト太郎'])->assertOk()->json();
        $guest = $e['members'][1]['id'];
        $this->assertTrue($e['members'][1]['guest']);

        $body = ['title' => '居酒屋', 'amount' => 6000, 'payer_id' => $alice, 'participant_ids' => [$alice, $guest], 'paid_on' => '2026-12-13'];
        $r = $this->as('a', 'Alice')->putJson('/api/events/e1/expenses/x1', $body)->assertOk()
            ->assertJsonPath('expenses.0.amount', 6000)->assertJsonPath('expenses.0.participant_ids', [$alice, $guest]);
        $this->assertSame('2026-12-13', $r->json('expenses.0.paid_on'));

        // 検証: 金額・参加者・他イベントの人
        $this->as('a', 'Alice')->putJson('/api/events/e1/expenses/x2', [...$body, 'amount' => 0])->assertStatus(422);
        $this->as('a', 'Alice')->putJson('/api/events/e1/expenses/x2', [...$body, 'participant_ids' => []])->assertStatus(422);
        $this->as('a', 'Alice')->putJson('/api/events/e1/expenses/x2', [...$body, 'payer_id' => 99999])->assertStatus(422);

        // 他人のイベントには触れない
        $this->as('b', 'Bob')->putJson('/api/events/e1/expenses/x3', $body)->assertStatus(404);
        $this->as('b', 'Bob')->deleteJson('/api/events/e1/expenses/x1')->assertStatus(404);
        $this->assertSame(1, Expense::count());

        // 支出に関わる名前だけの人は消せない。関わらなければ消せる
        $this->as('a', 'Alice')->deleteJson("/api/events/e1/members/$guest")->assertStatus(422);
        $this->as('a', 'Alice')->deleteJson('/api/events/e1/expenses/x1')->assertOk()->assertJsonCount(0, 'expenses');
        $this->as('a', 'Alice')->deleteJson("/api/events/e1/members/$guest")->assertOk()->assertJsonCount(1, 'members');
        $this->as('a', 'Alice')->deleteJson("/api/events/e1/members/$alice")->assertStatus(422); // ログイン中の人は消せない
    }

    public function test_recurring_expense_is_generated_monthly_without_duplicates(): void
    {
        Carbon::setTestNow('2026-12-20 03:00:00'); // JST 12:00
        $e = $this->as('a', 'Alice')->putJson('/api/events/e1', ['name' => '共有'])->json();
        $alice = $e['members'][0]['id'];
        $e = $this->as('a', 'Alice')->postJson('/api/events/e1/members', ['name' => '友人'])->json();
        $friend = $e['members'][1]['id'];

        $rule = ['title' => 'Netflix', 'amount' => 1200, 'payer_id' => $alice, 'participant_ids' => [$alice, $friend], 'day' => 25];
        $r = $this->as('a', 'Alice')->putJson('/api/events/e1/recurring/r1', $rule)->assertOk()
            ->assertJsonPath('recurring.0.next_on', '2026-12-25')->assertJsonCount(0, 'expenses');

        Carbon::setTestNow('2026-12-25 03:00:00'); // 当日 → 追加される
        $r = $this->as('a', 'Alice')->getJson('/api/events')->assertOk()->json();
        $this->assertSame(1, count($r[0]['expenses']));
        $this->assertSame('2026-12-25', $r[0]['expenses'][0]['paid_on']);
        $this->assertSame([$alice, $friend], $r[0]['expenses'][0]['participant_ids']);
        $this->assertSame('2027-01-25', $r[0]['recurring'][0]['next_on']);

        $this->as('a', 'Alice')->getJson('/api/events'); // 何度呼んでも増えない
        $this->assertSame(1, Expense::count());

        Carbon::setTestNow('2027-03-26 03:00:00'); // 止まっていた分(1,2,3月)も追いつく
        RecurringExpenses::run();
        $this->assertSame(4, Expense::count());
        $this->assertSame('2027-04-25', $this->as('a', 'Alice')->getJson('/api/events')->json('0.recurring.0.next_on'));
        Carbon::setTestNow();
    }

    public function test_recurring_day_rules(): void
    {
        $this->assertSame('2027-02-28', RecurringExpense::occurrence(2027, 2, 31)->toDateString()); // 月末に丸める
        $this->assertSame('2028-02-29', RecurringExpense::occurrence(2028, 2, 31)->toDateString());
        $this->assertSame('2027-01-01', RecurringExpense::firstOnOrAfter(Carbon::parse('2026-12-02'), 1)->toDateString());
        $this->assertSame('2026-12-02', RecurringExpense::firstOnOrAfter(Carbon::parse('2026-12-02'), 2)->toDateString());
        $this->assertSame('2027-02-28', RecurringExpense::following(Carbon::parse('2027-01-31'), 31)->toDateString());
    }

    public function test_recurring_validation_and_scope(): void
    {
        $e = $this->as('a', 'Alice')->putJson('/api/events/e1', ['name' => 'x'])->json();
        $alice = $e['members'][0]['id'];
        $rule = ['title' => 'N', 'amount' => 100, 'payer_id' => $alice, 'participant_ids' => [$alice], 'day' => 10];
        $this->as('a', 'Alice')->putJson('/api/events/e1/recurring/r1', [...$rule, 'day' => 32])->assertStatus(422);
        $this->as('a', 'Alice')->putJson('/api/events/e1/recurring/r1', [...$rule, 'day' => 0])->assertStatus(422);
        $this->as('b', 'Bob')->putJson('/api/events/e1/recurring/r1', $rule)->assertStatus(404);
        $this->as('a', 'Alice')->putJson('/api/events/e1/recurring/r1', $rule)->assertOk()->assertJsonCount(1, 'recurring');
        $this->as('b', 'Bob')->deleteJson('/api/events/e1/recurring/r1')->assertStatus(404);
        $this->as('a', 'Alice')->deleteJson('/api/events/e1/recurring/r1')->assertOk()->assertJsonCount(0, 'recurring');
    }

    public function test_payments_reduce_balance_and_settlement_date(): void
    {
        Carbon::setTestNow('2026-12-20 03:00:00'); // JST 12:00
        $e = $this->as('a', 'Alice')->putJson('/api/events/e1', ['name' => '旅行'])->json();
        $alice = $e['members'][0]['id'];
        $e = $this->as('a', 'Alice')->postJson('/api/events/e1/members', ['name' => '友人'])->json();
        $friend = $e['members'][1]['id'];
        $this->as('a', 'Alice')->putJson('/api/events/e1/expenses/x1', ['title' => '宿', 'amount' => 1001, 'payer_id' => $alice, 'participant_ids' => [$alice, $friend]])->assertOk();

        $transfers = fn () => Settlement::transfers(Event::with(['members', 'expenses.participants', 'payments'])->find('e1'));
        $this->assertSame([['from' => $friend, 'to' => $alice, 'amount' => 500]], $transfers());

        $body = ['from_id' => $friend, 'to_id' => $alice, 'amount' => 500];
        $this->as('b', 'Bob')->putJson('/api/events/e1/payments/p1', $body)->assertStatus(404);
        $this->as('a', 'Alice')->putJson('/api/events/e1/payments/p1', [...$body, 'to_id' => $friend])->assertStatus(422);
        $this->as('a', 'Alice')->putJson('/api/events/e1/payments/p1', $body)->assertOk()->assertJsonCount(1, 'payments');
        $this->as('a', 'Alice')->putJson('/api/events/e1/payments/p1', $body)->assertOk()->assertJsonCount(1, 'payments'); // 二度押し
        $this->assertSame([], $transfers());
        $this->as('a', 'Alice')->postJson('/api/events/e1/remind')->assertStatus(422); // 精算するものが無い
        $this->as('a', 'Alice')->deleteJson('/api/events/e1/payments/p1')->assertOk()->assertJsonCount(0, 'payments');
        $this->assertCount(1, $transfers());

        // 毎月の精算日: 当日9時以降に処理して翌月へ進む
        $this->as('a', 'Alice')->putJson('/api/events/e1/settlement-date', ['type' => 'monthly', 'day' => 25])
            ->assertOk()->assertJsonPath('settle_on', '2026-12-25')->assertJsonPath('settle_day', 25);
        Carbon::setTestNow('2026-12-24 23:00:00'); // JST 25日 8:00 はまだ
        SettlementNotifier::run();
        $this->assertSame('2026-12-25', Event::find('e1')->settle_on->format('Y-m-d'));
        Carbon::setTestNow('2026-12-25 00:30:00'); // JST 9:30
        SettlementNotifier::run();
        $this->assertSame('2027-01-25', Event::find('e1')->settle_on->format('Y-m-d'));

        // 1回だけ / 解除
        $this->as('a', 'Alice')->putJson('/api/events/e1/settlement-date', ['type' => 'once', 'date' => '2026-12-25'])->assertOk()->assertJsonPath('settle_day', null);
        SettlementNotifier::run();
        $this->assertSame('2026-12-25', Event::find('e1')->settle_notified_on->format('Y-m-d'));
        $this->as('a', 'Alice')->putJson('/api/events/e1/settlement-date', ['type' => 'once'])->assertStatus(422);
        $this->as('a', 'Alice')->putJson('/api/events/e1/settlement-date', ['type' => 'none'])->assertOk()->assertJsonPath('settle_on', null);
        Carbon::setTestNow();
    }
}
