<?php
// Copy this file to config.php (same folder) and fill in real values.
// config.php is never committed and never served (this folder is not public).
return [
    // 'production' on the live site: secure cookies, short error messages.
    'env' => 'production',
    // The address people open, without a trailing slash. Used in activation and reset links.
    'client_url' => 'https://app.saomainoibai.com',

    'db' => [
        'host' => 'localhost',
        'port' => 3306,
        'user' => 'change-me',
        'password' => 'change-me',
        'name' => 'change-me',
    ],

    // Long random text, at least 40 characters. Changing it signs everyone out.
    'jwt_secret' => 'replace-with-a-long-random-string',
    'jwt_expires_hours' => 8,
    'invite_ttl_hours' => 72,
    'reset_ttl_minutes' => 60,

    // Shown on "Quên mật khẩu?" and in "please call the center" messages.
    'center_phone' => '',
    // Which day "today's doses" belongs to.
    'center_tz' => 'Asia/Ho_Chi_Minh',

    // Photos. Must be OUTSIDE the public folder: photos are only served through /api/files.
    'upload_dir' => __DIR__ . '/../uploads',
    // Rate-limit counters and other small runtime files. Also outside the public folder.
    'var_dir' => __DIR__ . '/../var',

    // First setup only: while this is filled in, POST /api/setup/owner can create the Owner
    // (main Admin) account once, and /api/setup/owner-reset gives a new link if the Owner is
    // locked out. Put a long random value here, use it, then set it back to '' (empty).
    'setup_token' => '',

    // Email for activation, reset and notification messages. Leave host empty to turn email off
    // (links are then only shown on screen, to copy for Zalo).
    'smtp' => [
        'host' => '',
        'port' => 587,
        'user' => '',
        'password' => '',
        'from' => 'EC-RMS <no-reply@saomainoibai.com>',
    ],
];
