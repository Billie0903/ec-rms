<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Assignments;
use App\Services\Doses;
use App\Services\Rooms;
use App\V;
use App\Validators\RoomRules as R;

/** Rooms and beds, placements, primary nurses and the dose checklist. */
final class RoomRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        $id = V::idParam();
        $pid = fn (Request $q) => $q->valid['params']['id'];
        $body = fn (Request $q) => $q->valid['body'];

        // The room map (all staff) and room setup (Admin).
        $r->add('GET', '/rooms', $auth, $can('rooms.read'), fn () => Res::ok(Rooms::overview()));
        $r->add('POST', '/rooms', $auth, $can('rooms.manage'), V::step(['body' => R::createRoom()]),
            fn (Request $q) => Res::created(Rooms::createRoom($body($q), $q->user, $q->ip)));
        $r->add('PATCH', '/rooms/:id', $auth, $can('rooms.manage'), V::step(['params' => $id, 'body' => R::updateRoom()]),
            fn (Request $q) => Res::ok(Rooms::updateRoom($pid($q), $body($q), $q->user, $q->ip)));
        $r->add('PATCH', '/beds/:id', $auth, $can('rooms.manage'), V::step(['params' => $id, 'body' => R::updateBed()]),
            fn (Request $q) => Res::ok(Rooms::updateBed($pid($q), $body($q), $q->user, $q->ip)));
        $r->add('PUT', '/settings', $auth, $can('rooms.manage'), V::step(['body' => R::settings()]),
            fn (Request $q) => Res::ok(Rooms::saveSettings($body($q), $q->user, $q->ip)));
        $r->add('POST', '/residents/:id/placement', $auth, $can('placement.write'), V::step(['params' => $id, 'body' => R::placement()]),
            fn (Request $q) => Res::ok(Rooms::place($pid($q), $body($q), $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/placements', $auth, $can('rooms.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Rooms::history($pid($q))));

        // Primary nurses.
        $r->add('PUT', '/rooms/:id/primary-nurse', $auth, $can('assignments.manage'), V::step(['params' => $id, 'body' => R::assign()]),
            fn (Request $q) => Res::ok(Assignments::assignRoom($pid($q), $body($q), $q->user, $q->ip)));
        $r->add('PUT', '/residents/:id/primary-nurse', $auth, $can('assignments.manage'), V::step(['params' => $id, 'body' => R::assign()]),
            fn (Request $q) => Res::ok(Assignments::assignResident($pid($q), $body($q), $q->user, $q->ip)));
        $r->add('GET', '/assignments', $auth, $can('assignments.manage'), fn () => Res::ok(Assignments::overview()));
        $r->add('PUT', '/assignments', $auth, $can('assignments.manage'), V::step(['body' => R::bulkAssign()]),
            fn (Request $q) => Res::ok(Assignments::assignMany($body($q), $q->user, $q->ip)));
        $r->add('GET', '/assignments/nurses', $auth, $can('residents.read'), fn () => Res::ok(Assignments::nurseOptions()));

        // Doses.
        $r->add('GET', '/doses', $auth, $can('doses.read'), V::step(['query' => R::checklistQuery()]), function (Request $q) {
            $query = $q->valid['query'];
            $nurse = $query['nurseId'] ?? null;
            return Res::ok(Doses::checklist($query['date'] ?? null, null, $nurse === 'me' ? (int) $q->user['id'] : $nurse));
        });
        $r->add('GET', '/residents/:id/doses', $auth, $can('doses.read'), V::step(['params' => $id, 'query' => R::checklistQuery()]),
            fn (Request $q) => Res::ok(Doses::checklist($q->valid['query']['date'] ?? null, $pid($q))));
        $r->add('POST', '/medications/:id/doses', $auth, $can('doses.record'), V::step(['params' => $id, 'body' => R::dose()]),
            fn (Request $q) => Res::ok(Doses::record($pid($q), $body($q), $q->user, $q->ip)));
    }
}
