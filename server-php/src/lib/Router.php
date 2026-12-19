<?php
declare(strict_types=1);

namespace App;

/**
 * Routes are [METHOD, '/residents/:id', step, step, ..., handler]. Each step is a
 * callable(Request): void that may throw (authentication, permissions,
 * validation); the handler returns a Res. The first matching route wins.
 */
final class Router
{
    private array $routes = [];

    public function add(string $method, string $pattern, callable ...$steps): void
    {
        $regex = '#^' . preg_replace('#:([A-Za-z]+)#', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [$method, $regex, $steps];
    }

    public function dispatch(Request $req): Res
    {
        foreach ($this->routes as [$method, $regex, $steps]) {
            if ($method !== $req->method || !preg_match($regex, $req->path, $m)) continue;
            $req->params = array_map('rawurldecode', array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY));
            $handler = array_pop($steps);
            foreach ($steps as $step) $step($req);
            return $handler($req);
        }
        throw ApiError::notFound("Route {$req->method} /api{$req->path} does not exist.");
    }
}
