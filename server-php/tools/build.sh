#!/usr/bin/env bash
# Build the upload package for shared hosting (DirectAdmin / cPanel, PHP 8.1+ with pdo_mysql and gd).
#   bash server-php/tools/build.sh            (from the repository root)
# Result: build/ec-rms-php.zip with
#   public/          -> upload INTO the subdomain's folder (e.g. public_html/app)
#   ec-rms-app/      -> upload NEXT TO public_html (not inside it): code, photos, runtime files
#   install.sql      -> import once into the empty database with phpMyAdmin
# See server-php/README.md for the steps.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/build/ec-rms-php"
rm -rf "$OUT" "$ROOT/build/ec-rms-php.zip"
mkdir -p "$OUT/public" "$OUT/ec-rms-app"

echo "1/4 Building the React app"
# The center's phone under the sign-in form (override with VITE_CENTER_PHONE=... bash build.sh).
export VITE_CENTER_PHONE="${VITE_CENTER_PHONE-0965 319 566}"
(cd "$ROOT/client" && npm ci --no-audit --no-fund >/dev/null && npm run build >/dev/null)
cp -R "$ROOT/client/dist/." "$OUT/public/"

echo "2/4 Copying the PHP API"
# assets/ and index.html there are only a local test build (git-ignored): keep the one made above.
(cd "$ROOT/server-php/public" && tar --exclude=./assets --exclude=./index.html -cf - .) | tar -xf - -C "$OUT/public"
cp -R "$ROOT/server-php/src" "$OUT/ec-rms-app/src"
rm -f "$OUT/ec-rms-app/src/config.php"   # never ship a local config
for d in uploads var; do
  mkdir -p "$OUT/ec-rms-app/$d"
  cp "$ROOT/server-php/$d/.htaccess" "$OUT/ec-rms-app/$d/"
done
# Where index.php finds the code: ec-rms-app next to the public folder or a level or two higher.
cat > "$OUT/public/api/app-path.php" <<'PHP'
<?php
// Written by tools/build.sh. Returns the ec-rms-app/src folder (outside the public folder).
foreach ([2, 3, 4] as $up) {
    $dir = dirname(__DIR__, $up) . '/ec-rms-app/src';
    if (is_file($dir . '/bootstrap.php')) return $dir;
}
http_response_code(500);
exit('ec-rms-app folder not found. Upload it next to public_html (see README).');
PHP

echo "3/4 Writing install.sql (tables + the center's rooms and beds, no demo people)"
{
  echo "-- EC-RMS fresh install. Import ONCE into an empty database (phpMyAdmin > Import)."
  echo "-- Tables from database/schema.sql, plus the 13 rooms and 40 beds of the asset inventory."
  echo "SET NAMES utf8mb4;"
  sed -e '/^CREATE DATABASE/d' -e '/^USE /d' "$ROOT/database/schema.sql"
  echo
  sed -n '/^-- Rooms and beds:/,/^-- Current beds\./p' "$ROOT/database/seed.sql" | sed '$d'
} > "$OUT/install.sql"

echo "4/4 Zipping"
(cd "$ROOT/build" && zip -qr ec-rms-php.zip ec-rms-php)
echo "Done: build/ec-rms-php.zip"
