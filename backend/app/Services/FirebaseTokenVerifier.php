<?php

namespace App\Services;

use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

class FirebaseTokenVerifier
{
    /** Firebase の ID トークンを検証して claims を返す。失敗時は例外 */
    public function verify(string $token): array
    {
        $projectId = (string) config('services.firebase.project_id');
        if ($projectId === '') {
            throw new RuntimeException('FIREBASE_PROJECT_ID is not configured');
        }

        try {
            $claims = $this->decode($token, false);
        } catch (Throwable) {
            $claims = $this->decode($token, true); // 鍵ローテーション対策: 鍵を取り直して1回だけ再試行
        }

        if (($claims['iss'] ?? null) !== "https://securetoken.google.com/{$projectId}"
            || ($claims['aud'] ?? null) !== $projectId
            || empty($claims['sub'])) {
            throw new RuntimeException('invalid claims');
        }

        return $claims;
    }

    private function decode(string $token, bool $refresh): array
    {
        $keys = JWK::parseKeySet($this->jwks($refresh), 'RS256');
        JWT::$leeway = 30;

        return (array) JWT::decode($token, $keys);
    }

    private function jwks(bool $refresh): array
    {
        if ($refresh) {
            Cache::forget('firebase_jwks');
        }

        return Cache::remember('firebase_jwks', 3600, fn () => Http::timeout(10)
            ->get(config('services.firebase.jwks_url'))->throw()->json());
    }
}
