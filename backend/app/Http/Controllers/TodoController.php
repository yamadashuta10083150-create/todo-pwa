<?php

namespace App\Http\Controllers;

use App\Models\Todo;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TodoController extends Controller
{
    private const RULES = [
        'text' => ['required', 'string', 'max:200'],
        'parent_id' => ['nullable', 'string', 'regex:/^[A-Za-z0-9-]{1,64}$/'],
        'done' => ['boolean'],
        'due_at' => ['nullable', 'date'],
        'reminders' => ['array', 'max:5'],
        'reminders.*' => ['integer', 'min:0', 'max:525600', 'distinct'],
    ];

    public function index(Request $request): JsonResponse
    {
        $todos = Todo::where('user_id', $request->user()->id)->orderByDesc('created_at')->get();

        return response()->json($todos->map(fn (Todo $t) => $this->out($t))->values());
    }

    public function upsert(Request $request, string $id): JsonResponse
    {
        $this->assertId($id);
        $todo = $this->save($request->user(), $id, $request->validate(self::RULES));
        abort_if($todo === null, 403, 'forbidden');

        return response()->json($this->out($todo));
    }

    /** 端末に残っていた旧データの取り込み。他人のIDと衝突したものは無視する */
    public function import(Request $request): JsonResponse
    {
        $data = $request->validate([
            'todos' => ['required', 'array', 'max:200'],
            'todos.*.id' => ['required', 'string', 'regex:/^[A-Za-z0-9-]{1,64}$/'],
            ...collect(self::RULES)->mapWithKeys(fn ($v, $k) => ["todos.*.$k" => $v])->all(),
        ]);

        $n = 0;
        DB::transaction(function () use ($request, $data, &$n) {
            foreach (array_reverse($data['todos']) as $item) { // 古い順に作って created_at の順序を保つ
                if ($this->save($request->user(), $item['id'], $item)) {
                    $n++;
                }
            }
        });

        return response()->json(['imported' => $n]);
    }

    /** アプリ内の通知シートからの操作 (done / snooze5 / snooze60 / tomorrow) */
    public function action(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['action' => ['required', 'in:'.implode(',', Todo::ACTIONS)]]);
        $todo = Todo::where('id', $id)->where('user_id', $request->user()->id)->firstOrFail();
        $todo->applyAction($data['action']);

        return response()->json($this->out($todo->fresh()));
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        Todo::where('id', $id)->where('user_id', $request->user()->id)->delete();

        return response()->json(['ok' => true]);
    }

    private function save(User $user, string $id, array $data): ?Todo
    {
        $existing = Todo::find($id);
        if ($existing && $existing->user_id !== $user->id) {
            return null;
        }

        // 親は同じユーザーの最上位タスクのみ。子を持つタスクは子になれない(1階層)
        $parentId = $data['parent_id'] ?? null;
        if ($parentId !== null) {
            $parent = Todo::where('id', $parentId)->where('user_id', $user->id)->first();
            abort_if(
                ! $parent || $parent->parent_id !== null || $parentId === $id || Todo::where('parent_id', $id)->exists(),
                422,
                'invalid parent'
            );
        }

        $todo = Todo::updateOrCreate(['id' => $id], [
            'user_id' => $user->id,
            'parent_id' => $parentId,
            'text' => $data['text'],
            'done' => $data['done'] ?? false,
            'due_at' => $data['due_at'] ?? null,
            'reminder_offsets' => array_values($data['reminders'] ?? []),
        ]);
        $todo->rebuildReminders();

        return $todo;
    }

    private function assertId(string $id): void
    {
        abort_unless(preg_match('/^[A-Za-z0-9-]{1,64}$/', $id), 422, 'invalid id');
    }

    private function out(Todo $t): array
    {
        return [
            'id' => $t->id,
            'text' => $t->text,
            'parent_id' => $t->parent_id,
            'done' => $t->done,
            'due_at' => $t->due_at?->toIso8601String(),
            'reminders' => $t->reminder_offsets ?? [],
        ];
    }
}
