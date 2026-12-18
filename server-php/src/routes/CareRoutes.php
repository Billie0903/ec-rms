<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Care;
use App\V;
use App\Validators\CareRules as R;

/** Medications, vital signs, care notes and schedules. */
final class CareRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        $id = V::idParam();
        $pid = fn (Request $q) => $q->valid['params']['id'];

        $r->add('GET', '/residents/:id/medications', $auth, $can('medications.read'), V::step(['params' => $id, 'query' => R::medicationQuery()]),
            fn (Request $q) => Res::ok(Care::listMedications($pid($q), $q->valid['query'])));
        $r->add('POST', '/residents/:id/medications', $auth, $can('medications.write'), V::step(['params' => $id, 'body' => R::medication()]),
            fn (Request $q) => Res::created(Care::createMedication($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/vitals', $auth, $can('care.read'), V::step(['params' => $id, 'query' => R::vitalsQuery()]),
            fn (Request $q) => Res::ok(Care::listVitals($pid($q), $q->valid['query'])));
        $r->add('POST', '/residents/:id/vitals', $auth, $can('care.write'), V::step(['params' => $id, 'body' => R::vitals()]),
            fn (Request $q) => Res::created(Care::createVitals($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/care-notes', $auth, $can('care.read'), V::step(['params' => $id, 'query' => R::careNoteQuery()]),
            fn (Request $q) => Res::ok(Care::listCareNotes($pid($q), $q->valid['query'])));
        $r->add('POST', '/residents/:id/care-notes', $auth, $can('care.write'), V::step(['params' => $id, 'body' => R::careNote()]),
            fn (Request $q) => Res::created(Care::createCareNote($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('GET', '/residents/:id/schedules', $auth, $can('care.read'), V::step(['params' => $id, 'query' => R::scheduleQuery()]),
            fn (Request $q) => Res::ok(Care::listSchedules($pid($q), $q->valid['query'])));
        $r->add('POST', '/residents/:id/schedules', $auth, $can('care.write'), V::step(['params' => $id, 'body' => R::schedule()]),
            fn (Request $q) => Res::created(Care::createSchedule($pid($q), $q->valid['body'], $q->user, $q->ip)));

        $r->add('PUT', '/medications/:id', $auth, $can('medications.write'), V::step(['params' => $id, 'body' => R::medication()]),
            fn (Request $q) => Res::ok(Care::updateMedication($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('PATCH', '/medications/:id/stop', $auth, $can('medications.write'), V::step(['params' => $id]),
            fn (Request $q) => Res::ok(Care::stopMedication($pid($q), $q->user, $q->ip)));

        $r->add('PUT', '/care-notes/:id', $auth, $can('care.write'), V::step(['params' => $id, 'body' => R::careNote()]),
            fn (Request $q) => Res::ok(Care::updateCareNote($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('DELETE', '/care-notes/:id', $auth, $can('care.write'), $can('care.delete'), V::step(['params' => $id]),
            function (Request $q) use ($pid) { Care::deleteCareNote($pid($q), $q->user, $q->ip); return Res::noContent(); });

        $r->add('PUT', '/schedules/:id', $auth, $can('care.write'), V::step(['params' => $id, 'body' => R::schedule()]),
            fn (Request $q) => Res::ok(Care::updateSchedule($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('DELETE', '/schedules/:id', $auth, $can('care.write'), V::step(['params' => $id]),
            function (Request $q) use ($pid) { Care::deleteSchedule($pid($q), $q->user, $q->ip); return Res::noContent(); });
    }
}
