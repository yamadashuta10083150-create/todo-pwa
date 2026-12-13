<?php

namespace App\Http\Controllers;

use App\Models\Device;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DeviceController extends Controller
{
    /** この端末を通知先として登録(同じ端末を別ユーザーが使った場合は付け替え) */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'subscription' => ['required', 'array'],
            'subscription.endpoint' => ['required', 'url', 'max:2000'],
            'subscription.keys.p256dh' => ['required', 'string'],
            'subscription.keys.auth' => ['required', 'string'],
        ]);
        $endpoint = $data['subscription']['endpoint'];

        Device::updateOrCreate(['endpoint_hash' => Device::hash($endpoint)], [
            'user_id' => $request->user()->id,
            'endpoint' => $endpoint,
            'subscription' => $data['subscription'],
        ]);

        return response()->json(['ok' => true]);
    }

    public function destroy(Request $request): JsonResponse
    {
        $hash = Device::hash((string) $request->query('endpoint', ''));
        Device::where('user_id', $request->user()->id)->where('endpoint_hash', $hash)->delete();

        return response()->json(['ok' => true]);
    }
}
