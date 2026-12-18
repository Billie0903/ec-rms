<?php
// Every /api/... request lands here (see ../.htaccess).
// The application code lives outside the public folder: set EC_RMS_APP_DIR in
// .htaccess (SetEnv) if you put it somewhere other than ../../src.
$appDir = getenv('EC_RMS_APP_DIR') ?: __DIR__ . '/../../src';
require $appDir . '/bootstrap.php';
\App\App::run();
