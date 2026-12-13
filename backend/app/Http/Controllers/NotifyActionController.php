<?php

namespace App\Http\Controllers;

use App\Models\Todo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** 通知のボタンから呼ばれる(ログイン情報を持てないため、署名で認可する) */
class NotifyActionController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $data = $request->validate([
            'todo' => ['required', 'string', 'max:64'],
            'action' => ['required', 'in:'.implode(',', Todo::ACTIONS)],
            'exp' => ['required', 'integer'],
            'sig' => ['required', 'string'],
        ]);

        abort_unless($data['exp'] > time(), 403, 'expired');
        abort_unless(hash_equals(Todo::sign($data['todo'], $data['action'], $data['exp']), $data['sig']), 403, 'bad signature');

        $todo = Todo::find($data['todo']);
        $todo?->applyAction($data['action']);

        return response()->json(['ok' => true]);
    }
}
