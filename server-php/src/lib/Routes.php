<?php
declare(strict_types=1);

namespace App;

/** Every API route, in the order the Node app mounts them (the first match wins). */
final class Routes
{
    public static function build(): Router
    {
        $r = new Router();
        $r->add('GET', '/health', fn () => Res::ok(['status' => 'ok']));
        foreach (self::GROUPS as $group) ("App\\Routes\\{$group}")::register($r);
        return $r;
    }

    private const GROUPS = ['AuthRoutes', 'ResidentRoutes', 'CareRoutes', 'AdminRoutes', 'RoomRoutes', 'FamilyRoutes', 'SetupRoutes', 'DataRoutes', 'StockRoutes'];
}
