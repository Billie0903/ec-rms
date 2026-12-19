<?php
// Local development without Apache: php -S localhost:8000 dev-router.php
// (from the server-php folder). /api/... goes to the API, other paths to the React build in public/.
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (preg_match('#^/api(/|$)#', $path)) { require __DIR__ . '/public/api/index.php'; return true; }
$file = __DIR__ . '/public' . $path;
if ($path !== '/' && is_file($file)) return false;
if (is_file(__DIR__ . '/public/index.html')) { readfile(__DIR__ . '/public/index.html'); return true; }
http_response_code(404);
echo 'Build the React app first (see README).';
return true;
