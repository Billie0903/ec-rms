<?php
declare(strict_types=1);

namespace App\Routes;

use App\RateLimit;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Setup;
use App\V;
use App\Validators\UserRules;

/** First setup and Owner recovery, only while config.php has a setup_token (see services/Setup.php). */
final class SetupRoutes
{
    public static function register(Router $r): void
    {
        $limit = RateLimit::step('setup', 10, 900, 'Too many attempts. Please wait 15 minutes and try again.');
        $owner = V::obj([
            'token' => V::any(),
            'fullName' => UserRules::fullName(),
            'email' => V::str()->trim()->toLowerCase()->email('Enter a valid email address.')->max(255),
            'phone' => UserRules::phone(),
        ]);
        $r->add('POST', '/setup/owner', $limit, function (Request $q) use ($owner) {
            Setup::checkToken(is_array($q->body) ? ($q->body['token'] ?? null) : null); // 404 when setup is off, before anything else
            return Res::created(Setup::createOwner(V::parse($owner, $q->body), $q->ip));
        });
        $r->add('POST', '/setup/owner-reset', $limit, fn (Request $q) => Res::ok(Setup::ownerLink(is_array($q->body) ? $q->body : [], $q->ip)));
    }
}
