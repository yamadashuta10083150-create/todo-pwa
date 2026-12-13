<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\FirebaseTokenVerifier;
use Closure;
use Illuminate\Http\Request;
use Throwable;

class FirebaseAuth
{
    public function handle(Request $request, Closure $next)
    {
        $token = $request->bearerToken();
        abort_unless($token, 401, 'unauthenticated');

        try {
            $claims = app(FirebaseTokenVerifier::class)->verify($token);
        } catch (Throwable) {
            abort(401, 'invalid token');
        }

        $user = User::firstOrCreate(
            ['firebase_uid' => $claims['sub']],
            ['name' => $claims['name'] ?? null],
        );
        if (isset($claims['name']) && $user->name !== $claims['name']) {
            $user->update(['name' => $claims['name']]);
        }

        $request->setUserResolver(fn () => $user);

        return $next($request);
    }
}
