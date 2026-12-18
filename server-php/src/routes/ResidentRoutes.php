<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Care;
use App\Services\Residents;
use App\V;
use App\Validators\CareRules;
use App\Validators\ResidentRules as R;

/** /api/residents, allergies, conditions and archive requests. */
final class ResidentRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        $id = V::idParam();

        $r->add('GET', '/residents', $auth, $can('residents.read'), V::step(['query' => R::listQuery()]), function (Request $q) {
            $query = $q->valid['query'];
            if (($query['nurseId'] ?? null) === 'me') $query['nurseId'] = (int) $q->user['id'];
            $out = Residents::list($query);
            return Res::ok($out['rows'], $out['meta']);
        });
        $r->add('POST', '/residents', $auth, $can('residents.write'), V::step(['body' => R::resident()]),
            fn (Request $q) => Res::created(Residents::create($q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id', $auth, $can('residents.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Residents::get($q->valid['params']['id'])));
        $r->add('PUT', '/residents/:id', $auth, $can('residents.write'), V::step(['params' => $id, 'body' => R::resident()]),
            fn (Request $q) => Res::ok(Residents::update($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/residents/:id/archive-requests', $auth, $can('archive.request'), V::step(['params' => $id, 'body' => R::reason()]),
            fn (Request $q) => Res::created(Residents::requestArchive($q->valid['params']['id'], $q->valid['body']['reason'], $q->user, $q->ip)));
        $r->add('POST', '/residents/:id/archive', $auth, $can('residents.archive'), V::step(['params' => $id, 'body' => R::reason()]),
            fn (Request $q) => Res::ok(Residents::archive($q->valid['params']['id'], $q->valid['body']['reason'], $q->user, $q->ip)));
        $r->add('POST', '/residents/:id/restore', $auth, $can('residents.archive'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Residents::restore($q->valid['params']['id'], $q->user, $q->ip)));

        $r->add('GET', '/residents/:id/allergies', $auth, $can('allergies.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Care::listAllergies($q->valid['params']['id'])));
        $r->add('POST', '/residents/:id/allergies', $auth, $can('allergies.write'), V::step(['params' => $id, 'body' => CareRules::allergy()]),
            fn (Request $q) => Res::created(Care::createAllergy($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/conditions', $auth, $can('conditions.read'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Care::listConditions($q->valid['params']['id'])));
        $r->add('POST', '/residents/:id/conditions', $auth, $can('conditions.write'), V::step(['params' => $id, 'body' => CareRules::condition()]),
            fn (Request $q) => Res::created(Care::createCondition($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));

        $r->add('PUT', '/allergies/:id', $auth, $can('allergies.write'), V::step(['params' => $id, 'body' => CareRules::allergy()]),
            fn (Request $q) => Res::ok(Care::updateAllergy($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));
        $r->add('DELETE', '/allergies/:id', $auth, $can('allergies.write'), V::step(['params' => $id]),
            function (Request $q) { Care::deleteAllergy($q->valid['params']['id'], $q->user, $q->ip); return Res::noContent(); });
        $r->add('PUT', '/conditions/:id', $auth, $can('conditions.write'), V::step(['params' => $id, 'body' => CareRules::condition()]),
            fn (Request $q) => Res::ok(Care::updateCondition($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));
        $r->add('DELETE', '/conditions/:id', $auth, $can('conditions.write'), V::step(['params' => $id]),
            function (Request $q) { Care::deleteCondition($q->valid['params']['id'], $q->user, $q->ip); return Res::noContent(); });

        $r->add('GET', '/archive-requests', $auth, $can('residents.archive'), V::step(['query' => R::archiveQuery()]),
            fn (Request $q) => Res::ok(\App\Models\DeletionRequestModel::list($q->valid['query']['status'])));
        $r->add('PATCH', '/archive-requests/:id', $auth, $can('residents.archive'), V::step(['params' => $id, 'body' => R::review()]),
            fn (Request $q) => Res::ok(Residents::reviewArchiveRequest($q->valid['params']['id'], $q->valid['body'], $q->user, $q->ip)));
    }
}
