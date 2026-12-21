<?php
declare(strict_types=1);

namespace App\Routes;

use App\Auth;
use App\Request;
use App\Res;
use App\Router;
use App\Services\Exports;
use App\Services\Stock;
use App\V;
use App\Validators\StockRules as R;
use App\Xlsx;

/** /api/stock/... : medicine and supplies stock ("Kho thuốc & vật tư"). */
final class StockRoutes
{
    public static function register(Router $r): void
    {
        $auth = [Auth::class, 'authenticate'];
        $can = [Auth::class, 'can'];
        $id = V::idParam();
        $pid = fn (Request $q) => $q->valid['params']['id'];

        $r->add('GET', '/stock/categories', $auth, $can('stock.read'), fn () => Res::ok(Stock::categories()));
        $r->add('POST', '/stock/categories', $auth, $can('stock.manage'), V::step(['body' => R::category()]),
            fn (Request $q) => Res::created(Stock::createCategory($q->valid['body'], $q->user, $q->ip)));
        $r->add('PATCH', '/stock/categories/:id', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::category()]),
            fn (Request $q) => Res::ok(Stock::updateCategory($pid($q), $q->valid['body'], $q->user, $q->ip)));

        $r->add('GET', '/stock/items', $auth, $can('stock.read'), fn (Request $q) => Res::ok(Stock::items(($q->query['includeInactive'] ?? '') === 'true')));
        $r->add('POST', '/stock/items', $auth, $can('stock.manage'), V::step(['body' => R::item()]),
            fn (Request $q) => Res::created(Stock::createItem($q->valid['body'], $q->user, $q->ip)));
        $r->add('PATCH', '/stock/items/:id', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::item()]),
            fn (Request $q) => Res::ok(Stock::updateItem($pid($q), $q->valid['body'], $q->user, $q->ip)));

        $r->add('GET', '/stock/overview', $auth, $can('stock.read'), fn () => Res::ok(Stock::overview()));
        $r->add('GET', '/stock/batches', $auth, $can('stock.read'), V::step(['query' => R::batchesQuery()]), function (Request $q) {
            $v = $q->valid['query'];
            return Res::ok(Stock::batches($v['itemId'], $v['residentId'] ?? null, $v['center'] === 'true', $v['includeFinished'] === 'true'));
        });
        $r->add('POST', '/stock/receive', $auth, $can('stock.receive'), V::step(['body' => R::receive()]),
            fn (Request $q) => Res::created(Stock::receive($q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/issue', $auth, $can('stock.issue'), V::step(['body' => R::issue()]),
            fn (Request $q) => Res::ok(Stock::issue($q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/batches/:id/open', $auth, $can('stock.issue'), V::step(['params' => $id, 'body' => R::open()]),
            fn (Request $q) => Res::ok(Stock::open($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/batches/:id/count', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::count()]),
            fn (Request $q) => Res::ok(Stock::count($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/batches/:id/discard', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::remove()]),
            fn (Request $q) => Res::ok(Stock::remove($pid($q), 'discard', $q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/batches/:id/return', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::remove()]),
            fn (Request $q) => Res::ok(Stock::remove($pid($q), 'return', $q->valid['body'], $q->user, $q->ip)));

        $r->add('GET', '/stock/movements', $auth, $can('stock.read'), V::step(['query' => R::movementsQuery()]), function (Request $q) {
            $v = $q->valid['query'];
            $out = Stock::movements([...$v, 'fromCenter' => ($v['fromCenter'] ?? '') === 'true']);
            return Res::ok($out['rows'], $out['meta']);
        });
        $r->add('GET', '/stock/covered', $auth, $can('stock.read'), V::step(['query' => R::rangeQuery()]),
            fn (Request $q) => Res::ok(Stock::covered($q->valid['query']['from'] ?? null, $q->valid['query']['to'] ?? null)));

        $r->add('GET', '/stock/restock', $auth, $can('stock.read'), fn (Request $q) => Res::ok(Stock::restock($q->user)));
        $r->add('GET', '/stock/counts', $auth, $can('stock.read'), fn (Request $q) => Res::ok(Stock::counts($q->user)));
        $r->add('POST', '/stock/restock/:id/call', $auth, $can('calls.log'), V::step(['params' => $id, 'body' => R::call()]),
            fn (Request $q) => Res::ok(Stock::logCall($pid($q), $q->valid['body'], $q->user, $q->ip)));
        $r->add('POST', '/stock/restock/:id/close', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::close()]),
            fn (Request $q) => Res::ok(Stock::closeByStaff($pid($q), $q->valid['body']['status'], $q->valid['body']['note'] ?? null, $q->user, $q->ip)));

        $r->add('GET', '/stock/match', $auth, $can('stock.manage'), fn () => Res::ok(Stock::matchList()));
        $r->add('PUT', '/medications/:id/stock', $auth, $can('stock.manage'), V::step(['params' => $id, 'body' => R::link()]),
            fn (Request $q) => Res::ok(Stock::linkMedication($pid($q), $q->valid['body'], $q->user, $q->ip)));

        $r->add('GET', '/stock/export/:kind', $auth, $can('stock.read'), V::step(['params' => R::exportParams(), 'query' => R::rangeQuery()]), function (Request $q) {
            [$name, $bytes] = Exports::stock($q->valid['params']['kind'], $q->valid['query'], $q->user, $q->ip);
            return Res::download($bytes, $name, Xlsx::MIME);
        });
    }
}
