#!/usr/bin/env bash
# Fresh demo database "ecphp" for the side-by-side check (schema + seed).
# MYSQL defaults to the local test server on /tmp/my8/s.sock; override with MYSQL="mysql -u... -p...".
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
MYSQL="${MYSQL:-mysql -uroot -S /tmp/my8/s.sock}"
$MYSQL -e "DROP DATABASE IF EXISTS ecphp; CREATE DATABASE ecphp CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
sed 's/^CREATE DATABASE.*$//; s/^USE ec_rms;/USE ecphp;/' "$ROOT/database/schema.sql" | $MYSQL
sed 's/^USE ec_rms;/USE ecphp;/' "$ROOT/database/seed.sql" | $MYSQL
