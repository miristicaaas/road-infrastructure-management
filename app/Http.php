<?php

declare(strict_types=1);

namespace App;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class Http
{
    public static function json(mixed $payload, int $status = 200): JsonResponse
    {
        return response()->json($payload, $status, [], JSON_UNESCAPED_UNICODE);
    }

    public static function body(?Request $request = null): array
    {
        $req = $request ?? request();
        $raw = (string) $req->getContent();
        if ($raw === '') {
            $all = $req->request->all();

            return is_array($all) ? $all : [];
        }
        $data = json_decode($raw, true);
        if (! is_array($data)) {
            throw new HttpException(400, 'Body harus berupa JSON.');
        }

        return $data;
    }

    /** Data kiriman: form (multipart, untuk unggah berkas) atau JSON. */
    public static function input(?Request $request = null): array
    {
        $req = $request ?? request();
        $type = (string) $req->header('Content-Type', '');
        if (str_starts_with($type, 'multipart/form-data')) {
            return $req->post();
        }

        return self::body($req);
    }

    public static function query(?string $key = null, mixed $default = null): mixed
    {
        $all = request()->query();
        if ($key === null) {
            return $all;
        }

        return $all[$key] ?? $default;
    }

    public static function clientIp(): string
    {
        try {
            return (string) (request()->ip() ?? '');
        } catch (\Throwable) {
            return (string) ($_SERVER['REMOTE_ADDR'] ?? '');
        }
    }
}
