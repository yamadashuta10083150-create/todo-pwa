<?php

namespace App\Http\Controllers;

use App\Models\Reminder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;

class ReminderController extends Controller
{
    public function vapidKey(): JsonResponse
    {
        return response()->json(['key' => config('services.webpush.public_key')]);
    }

    /** 作成・更新(upsert)。idはフロントのTODO id */
    public function upsert(Request $request, string $id): JsonResponse
    {
        abort_unless(preg_match('/^[A-Za-z0-9-]{1,64}$/', $id), 422, 'invalid id');

        $data = $request->validate([
            'subscription' => ['required', 'array'],
            'subscription.endpoint' => ['required', 'url', 'max:2000'],
            'subscription.keys.p256dh' => ['required', 'string'],
            'subscription.keys.auth' => ['required', 'string'],
            'title' => ['required', 'string', 'max:200'],
            'remind_at' => ['required', 'date'],
        ]);

        $hash = Reminder::hash($data['subscription']['endpoint']);
        $existing = Reminder::find($id);
        abort_if($existing && $existing->endpoint_hash !== $hash, 403, 'forbidden');

        $reminder = Reminder::updateOrCreate(['id' => $id], [
            'endpoint' => $data['subscription']['endpoint'],
            'endpoint_hash' => $hash,
            'subscription' => $data['subscription'],
            'title' => $data['title'],
            'remind_at' => $data['remind_at'],
            'sent_at' => null,
        ]);

        return response()->json(['id' => $reminder->id, 'remind_at' => $reminder->remind_at]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $endpoint = (string) $request->query('endpoint', '');
        Reminder::where('id', $id)->where('endpoint_hash', Reminder::hash($endpoint))->delete();

        return response()->json(['ok' => true]);
    }

    /** 外部cron(cron-job.org等)から毎分叩く。スケジューラ代わり */
    public function dispatch(Request $request): JsonResponse
    {
        $token = (string) config('services.webpush.cron_token');
        abort_unless($token !== '' && hash_equals($token, (string) $request->bearerToken()), 401);

        Artisan::call('reminders:send');

        return response()->json(['output' => trim(Artisan::output())]);
    }
}
