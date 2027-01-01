<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Auth;
use App\HttpException;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class ApiCsrfMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! in_array($request->getMethod(), ['GET', 'HEAD', 'OPTIONS'], true)) {
            $headerToken = (string) $request->header('X-CSRF-TOKEN', '');
            if (! hash_equals(Auth::csrfToken(), $headerToken)) {
                throw new HttpException(419, 'Token CSRF tidak valid.');
            }
        }

        return $next($request);
    }
}
