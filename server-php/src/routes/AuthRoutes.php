<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\RateLimit;
use App\Request;
use App\Res;
use App\Router;
use App\Services\AuthService;
use App\V;
use App\Validators\AuthRules as R;

/** /api/auth/... */
final class AuthRoutes
{
    public static function register(Router $r): void
    {
        // One counter for sign-in, activation and password changes (as in the Node app).
        $login = RateLimit::step('login', 10, 900, 'Too many attempts. Please wait 15 minutes and try again.');
        // Reset requests: few per address, so nobody can flood someone's inbox.
        $reset = RateLimit::step('reset', 5, 900, 'Too many requests. Please wait 15 minutes and try again.');
        $auth = [Auth::class, 'authenticate'];

        $r->add('POST', '/auth/login', $login, V::step(['body' => R::login()]), function (Request $q) {
            $out = AuthService::login($q->valid['body'], $q->ip);
            Auth::setCookie($out['token']);
            return Res::ok(['user' => Auth::withPermissions($out['user'])]);
        });
        $r->add('POST', '/auth/logout', function () {
            Auth::clearCookie();
            return Res::noContent();
        });
        $r->add('GET', '/auth/me', $auth, fn (Request $q) => Res::ok(['user' => Auth::withPermissions($q->user)]));
        $r->add('GET', '/auth/invites/:token', V::step(['params' => R::tokenParam()]),
            fn (Request $q) => Res::ok(AuthService::checkInvite($q->valid['params']['token'])));
        $r->add('POST', '/auth/activate', $login, V::step(['body' => R::activate()]), function (Request $q) {
            $out = AuthService::activate($q->valid['body'], $q->ip);
            Auth::setCookie($out['token']);
            return Res::ok(['user' => Auth::withPermissions($out['user'])]);
        });
        $r->add('POST', '/auth/forgot-password', $reset, V::step(['body' => R::forgot()]),
            fn (Request $q) => Res::ok(AuthService::forgotPassword($q->valid['body'], $q->ip)));
        $r->add('GET', '/auth/reset/:token', V::step(['params' => R::tokenParam()]),
            fn (Request $q) => Res::ok(AuthService::checkReset($q->valid['params']['token'])));
        $r->add('POST', '/auth/reset-password', $login, V::step(['body' => R::reset()]), function (Request $q) {
            $out = AuthService::resetPassword($q->valid['body'], $q->ip);
            Auth::setCookie($out['token']);
            return Res::ok(['user' => Auth::withPermissions($out['user'])]);
        });
        $r->add('POST', '/auth/change-password', $auth, $login, V::step(['body' => R::changePassword()]), function (Request $q) {
            $out = AuthService::changePassword((int) $q->user['id'], $q->valid['body'], $q->ip);
            Auth::setCookie($out['token']);
            return Res::noContent();
        });
    }
}
