<?php
declare(strict_types=1);

// Loads the configuration and the classes. Used by public/api/index.php, scripts/ and tests/.
define('APP_DIR', __DIR__);

spl_autoload_register(function (string $class): void {
    if (!str_starts_with($class, 'App\\')) return;
    $parts = explode('\\', substr($class, 4));
    $dirs = ['Models' => 'models', 'Services' => 'services', 'Routes' => 'routes', 'Validators' => 'validators'];
    $file = count($parts) > 1 && isset($dirs[$parts[0]])
        ? APP_DIR . '/' . $dirs[$parts[0]] . '/' . $parts[1] . '.php'
        : APP_DIR . '/lib/' . implode('/', $parts) . '.php';
    if (is_file($file)) require $file;
});

require APP_DIR . '/lib/vendor/PHPMailer/Exception.php';
require APP_DIR . '/lib/vendor/PHPMailer/PHPMailer.php';
require APP_DIR . '/lib/vendor/PHPMailer/SMTP.php';

\App\Config::load();
