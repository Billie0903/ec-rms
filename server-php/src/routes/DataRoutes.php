<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\CareLog;
use App\V;
use App\Validators\DataRules as R;

/** Care log, and spreadsheets (export and import). */
final class DataRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];

        // Everyone's log for Admin, head nurse and pharmacist; other clinical staff get their own.
        $r->add('GET', '/care-log', $auth, $can('carelog.read_own'), V::step(['query' => R::careLogQuery()]),
            fn (Request $q) => Res::ok(CareLog::get($q->valid['query'], $q->user)));
    }
}
