<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\CareLog;
use App\Services\Exports;
use App\Services\Imports;
use App\Xlsx;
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

        // Spreadsheets. The template has no data, but only the people who can import need it.
        $r->add('GET', '/import/template', $auth, $can('data.import'), function () {
            [$name, $bytes] = Imports::template();
            return Res::download($bytes, $name, Xlsx::MIME);
        });
        $r->add('POST', '/import/preview', $auth, $can('data.import'), function (Request $q) {
            $file = $q->files['file'] ?? ['error' => (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && !$q->files ? UPLOAD_ERR_INI_SIZE : UPLOAD_ERR_NO_FILE];
            return Res::ok(Imports::preview($file, $q->user));
        });
        $r->add('POST', '/import/commit', $auth, $can('data.import'), V::step(['body' => R::importCommit()]),
            fn (Request $q) => Res::created(Imports::commit($q->valid['body']['token'], $q->user, $q->ip)));
        $r->add('GET', '/export/:kind', $auth, $can('data.export'), V::step(['params' => R::exportParams(), 'query' => R::exportQuery()]), function (Request $q) {
            [$name, $bytes] = Exports::export($q->valid['params']['kind'], $q->valid['query'], $q->user, $q->ip);
            return Res::download($bytes, $name, Xlsx::MIME);
        });
    }
}
