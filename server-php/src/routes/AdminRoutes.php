<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Audit;
use App\Services\Family;
use App\Services\Relatives;
use App\Services\RolePermissions;
use App\Services\Users;
use App\V;
use App\Validators\UserRules as R;

/** Accounts, relative links, audit log and the family view. */
final class AdminRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        // Admins manage every account; Office (users.manage_staff) every account except Admins (checked in Users).
        $accounts = Auth::canAny('users.manage', 'users.manage_staff');
        $id = V::idParam();
        $pid = fn (Request $q) => $q->valid['params']['id'];

        $r->add('GET', '/residents/:id/relatives', $auth, $can('relatives.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Relatives::list($pid($q))));
        $r->add('POST', '/residents/:id/relatives', $auth, $can('relatives.write'), V::step(['params' => $id, 'body' => R::createLink()]),
            fn (Request $q) => Res::created(Relatives::link($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('PATCH', '/resident-relatives/:id', $auth, $can('relatives.write'), V::step(['params' => $id, 'body' => R::updateLink()]),
            fn (Request $q) => Res::ok(Relatives::update($pid($q), $q->valid['body'], $q->user, $q->ip)));

        // Office links relatives too, so it may search relative accounts (and only those).
        $r->add('GET', '/users/relatives', $auth, $can('relatives.write'), V::step(['query' => R::listQuery()]),
            fn (Request $q) => Res::ok(Users::list([...$q->valid['query'], 'role' => 'relative'])));
        // Office can also give a relative a password reset link (to send by Zalo).
        $r->add('POST', '/users/relatives/:id/reset-link', $auth, $can('relatives.write'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Users::issueResetLink($pid($q), $q->user, $q->ip, true)));
        $r->add('GET', '/users', $auth, $accounts, V::step(['query' => R::listQuery()]),
            fn (Request $q) => Res::ok(Users::list($q->valid['query'], $q->user)));
        $r->add('POST', '/users', $auth, $accounts, V::step(['body' => R::create()]),
            fn (Request $q) => Res::created(Users::create($q->valid['body'], $q->user, $q->ip)));
        $r->add('PATCH', '/users/:id', $auth, $accounts, V::step(['params' => $id, 'body' => R::update()]),
            fn (Request $q) => Res::ok(Users::update($pid($q), $q->valid['body'], $q->user, $q->ip)));
        // Owner only (checked in the service), and only accounts that were never activated.
        $r->add('DELETE', '/users/:id', $auth, $accounts, V::step(['params' => $id]), function (Request $q) use ($pid) {
            Users::delete($pid($q), $q->user, $q->ip);
            return Res::ok(['deleted' => true]);
        });
        // Everyone else who manages accounts asks the Owner.
        $r->add('GET', '/users/delete-requests', $auth, $accounts, fn (Request $q) => Res::ok(Users::deleteRequests($q->user)));
        $r->add('POST', '/users/:id/delete-request', $auth, $accounts, V::step(['params' => $id, 'body' => R::deleteRequest()]), function (Request $q) use ($pid) {
            Users::requestDelete($pid($q), $q->valid['body']['reason'], $q->user, $q->ip);
            return Res::created(['requested' => true]);
        });
        $r->add('DELETE', '/users/:id/delete-request', $auth, $accounts, V::step(['params' => $id]), function (Request $q) use ($pid) {
            Users::clearDeleteRequest($pid($q), $q->user, $q->ip);
            return Res::ok(['cleared' => true]);
        });
        $r->add('POST', '/users/:id/resend-invite', $auth, $accounts, V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Users::resendInvite($pid($q), $q->user, $q->ip)));
        $r->add('POST', '/users/:id/reset-link', $auth, $accounts, V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Users::issueResetLink($pid($q), $q->user, $q->ip)));

        // The "Phân quyền" board.
        $r->add('GET', '/permissions', $auth, $can('permissions.manage'), fn () => Res::ok(RolePermissions::board()));
        $r->add('PUT', '/permissions', $auth, $can('permissions.manage'), V::step(['body' => R::permissionSwitch()]),
            fn (Request $q) => Res::ok(RolePermissions::set($q->valid['body']['role'], $q->valid['body']['permission'], $q->valid['body']['allowed'], $q->user, $q->ip)));
        $r->add('POST', '/permissions/reset', $auth, $can('permissions.manage'), V::step(['body' => R::permissionReset()]),
            fn (Request $q) => Res::ok(RolePermissions::reset($q->valid['body']['role'] ?? null, $q->user, $q->ip)));

        $r->add('GET', '/audit-logs', $auth, $can('audit.read'), V::step(['query' => R::auditQuery()]), function (Request $q) {
            $out = Audit::list($q->valid['query']);
            return Res::ok($out['rows'], $out['meta']);
        });

        $r->add('GET', '/family/residents', $auth, $can('family.read'), fn (Request $q) => Res::ok(Family::listResidents($q->user)));
        $r->add('GET', '/family/residents/:id', $auth, $can('family.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Family::getResident($pid($q), $q->user)));
    }
}
