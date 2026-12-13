<?php

namespace Tests\Feature;

use App\Models\Device;
use App\Models\Reminder;
use App\Models\Todo;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ApiTest extends TestCase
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

    private function token(string $uid, string $name = 'Alice', array $over = []): string
    {
        return JWT::encode(array_merge([
            'iss' => 'https://securetoken.google.com/demo-proj', 'aud' => 'demo-proj',
            'sub' => $uid, 'name' => $name, 'iat' => time() - 5, 'exp' => time() + 3600,
        ], $over), $this->privateKey, 'RS256', 'k1');
    }

    private function as(string $uid, string $name = 'Alice')
    {
        return $this->withHeader('Authorization', 'Bearer '.$this->token($uid, $name));
    }

    public function test_rejects_missing_and_bad_tokens(): void
    {
        $this->getJson('/api/todos')->assertStatus(401);
        $this->withHeader('Authorization', 'Bearer abc.def.ghi')->getJson('/api/todos')->assertStatus(401);
        $this->withHeader('Authorization', 'Bearer '.$this->token('u1', 'A', ['aud' => 'other']))->getJson('/api/todos')->assertStatus(401);
        $this->withHeader('Authorization', 'Bearer '.$this->token('u1', 'A', ['exp' => time() - 3600]))->getJson('/api/todos')->assertStatus(401);
    }

    public function test_creates_user_and_crud_and_isolation(): void
    {
        $due = now()->addDays(2)->toIso8601String();
        $this->as('u1')->putJson('/api/todos/t-1', ['text' => '牛乳', 'done' => false, 'due_at' => $due, 'reminders' => [30, 60, 1440]])
            ->assertOk()->assertJsonPath('reminders', [30, 60, 1440]);
        $this->assertDatabaseHas('users', ['firebase_uid' => 'u1', 'name' => 'Alice']);
        $this->assertSame(3, Reminder::count());

        $this->as('u1')->getJson('/api/todos')->assertOk()->assertJsonCount(1)->assertJsonPath('0.text', '牛乳');
        $this->as('u2', 'Bob')->getJson('/api/todos')->assertOk()->assertJsonCount(0);
        $this->as('u2', 'Bob')->putJson('/api/todos/t-1', ['text' => 'hack'])->assertStatus(403);
        $this->as('u2', 'Bob')->deleteJson('/api/todos/t-1')->assertOk();
        $this->assertSame(1, Todo::count());

        // 編集で2個に減らす / 完了で全削除
        $this->as('u1')->putJson('/api/todos/t-1', ['text' => '牛乳', 'due_at' => $due, 'reminders' => [60, 1440]])->assertOk();
        $this->assertSame(2, Reminder::count());
        $this->as('u1')->putJson('/api/todos/t-1', ['text' => '牛乳', 'done' => true, 'due_at' => $due, 'reminders' => [60]])->assertOk();
        $this->assertSame(0, Reminder::count());

        $this->as('u1')->deleteJson('/api/todos/t-1')->assertOk();
        $this->assertSame(0, Todo::count());
    }

    public function test_validation_limits(): void
    {
        $due = now()->addDays(2)->toIso8601String();
        $this->as('u1')->putJson('/api/todos/a', ['text' => 'x', 'due_at' => $due, 'reminders' => [1, 2, 3, 4, 5, 6]])->assertStatus(422);
        $this->as('u1')->putJson('/api/todos/a', ['text' => 'x', 'due_at' => $due, 'reminders' => [5, 5]])->assertStatus(422);
        $this->as('u1')->putJson('/api/todos/a', ['text' => '', 'due_at' => $due])->assertStatus(422);
    }

    public function test_past_reminder_not_created_and_import(): void
    {
        $due = now()->addMinutes(20)->toIso8601String();
        $this->as('u1')->putJson('/api/todos/p', ['text' => 'x', 'due_at' => $due, 'reminders' => [0, 30]])->assertOk();
        $this->assertSame(1, Reminder::count()); // 30分前は既に過去

        $this->as('u1')->postJson('/api/todos/import', ['todos' => [
            ['id' => 'i-1', 'text' => 'a', 'done' => false, 'due_at' => null, 'reminders' => []],
            ['id' => 'p', 'text' => 'dup', 'reminders' => []],
        ]])->assertOk()->assertJsonPath('imported', 2);

        $this->as('u2')->postJson('/api/todos/import', ['todos' => [['id' => 'p', 'text' => 'steal', 'reminders' => []]]])
            ->assertOk()->assertJsonPath('imported', 0);
        $this->assertSame('dup', Todo::find('p')->text);
    }

    public function test_devices_register_reassign_and_delete(): void
    {
        $sub = ['endpoint' => 'https://push.example/abc', 'keys' => ['p256dh' => 'x', 'auth' => 'y']];
        $this->as('u1')->putJson('/api/devices', ['subscription' => $sub])->assertOk();
        $this->as('u1')->putJson('/api/devices', ['subscription' => $sub])->assertOk();
        $this->assertSame(1, Device::count());

        $this->as('u2', 'Bob')->putJson('/api/devices', ['subscription' => $sub])->assertOk(); // 端末の持ち主が変わる
        $this->assertSame(1, Device::count());
        $this->assertSame(User::where('firebase_uid', 'u2')->first()->id, Device::first()->user_id);

        $this->as('u1')->deleteJson('/api/devices?endpoint='.urlencode($sub['endpoint']))->assertOk();
        $this->assertSame(1, Device::count()); // 他人の端末は消せない
        $this->as('u2', 'Bob')->deleteJson('/api/devices?endpoint='.urlencode($sub['endpoint']))->assertOk();
        $this->assertSame(0, Device::count());
    }

    public function test_cron_requires_token(): void
    {
        config(['services.webpush.cron_token' => 'tok']);
        $this->postJson('/api/cron/dispatch')->assertStatus(401);
        $this->withHeader('Authorization', 'Bearer tok')->postJson('/api/cron/dispatch')->assertOk();
    }

    public function test_send_command_holds_without_devices_and_expires_stale(): void
    {
        $keys = \Minishlink\WebPush\VAPID::createVapidKeys();
        config(['services.webpush.public_key' => $keys['publicKey'], 'services.webpush.private_key' => $keys['privateKey']]);
        $user = User::create(['firebase_uid' => 'u1', 'name' => 'A']);
        $todo = Todo::create(['id' => 't', 'user_id' => $user->id, 'text' => 'x', 'due_at' => now()->addHour(), 'reminder_offsets' => [0]]);
        $fresh = Reminder::create(['todo_id' => 't', 'minutes' => 0, 'remind_at' => now()->subMinute()]);
        $stale = Reminder::create(['todo_id' => 't', 'minutes' => 5, 'remind_at' => now()->subHours(7)]);

        $this->artisan('reminders:send')->assertSuccessful();
        $this->assertNull($fresh->fresh()->sent_at);    // 端末なし → 保留
        $this->assertNotNull($stale->fresh()->sent_at); // 古すぎる → 破棄
    }
}
