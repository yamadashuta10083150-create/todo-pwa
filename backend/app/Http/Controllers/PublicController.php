<?php

namespace App\Http\Controllers;

use App\Services\RecurringExpenses;
use App\Services\SettlementNotifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;

class PublicController extends Controller
{
    public function vapidKey(): JsonResponse
    {
        return response()->json(['key' => config('services.webpush.public_key')]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['name' => $request->user()->name]);
    }

    /** 外部cron(cron-job.org)から毎分叩く */
    public function dispatch(Request $request): JsonResponse
    {
        $token = (string) config('services.webpush.cron_token');
        abort_unless($token !== '' && hash_equals($token, (string) $request->bearerToken()), 401);

        RecurringExpenses::run(); // 定期支出(割り勘)
        SettlementNotifier::run(); // 精算日の通知
        Artisan::call('reminders:send');

        return response()->json(['output' => trim(Artisan::output())]);
    }
}
