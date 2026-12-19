<?php
// Every /api/... request lands here (see ../.htaccess).
// The application code (src, uploads, var) lives outside the public folder. Where it is:
//   1. the EC_RMS_APP_DIR environment variable, if the host lets you set one;
//   2. else the path returned by app-path.php next to this file (the build writes it);
//   3. else ../../src (the layout of this repository).
$appDir = getenv('EC_RMS_APP_DIR')
    ?: (is_file(__DIR__ . '/app-path.php') ? require __DIR__ . '/app-path.php' : __DIR__ . '/../../src');
require $appDir . '/bootstrap.php';
\App\App::run();
