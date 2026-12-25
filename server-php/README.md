# EC-RMS API in PHP (for the live site)

The center's hosting (DirectAdmin on CloudLinux) runs PHP and MySQL but not Node.js,
so the API also exists in plain PHP. It answers the same `/api/...` requests with the
same JSON as the Node server in `server/`, so the React app in `client/` is used unchanged.

- PHP 8.1 or newer with `pdo_mysql`, `gd`, `mbstring` (all standard on shared hosting).
  `exif` is optional (turns phone photos upright).
- No framework and no Composer on the host. PHPMailer 6 is included in `src/lib/vendor`.
- MySQL 8 or MariaDB 10.6+.

Since December 2026 the PHP API is the one that goes live, and new features are built
here only (Leah's choice, to avoid doing every change twice). The Node server in `server/`
is kept as it was for the class demo. The side-by-side check below still covers everything
both servers have; these exist only in PHP:

- Photo updates for families are deleted after `photoRetentionDays` (setting, default 7;
  clean-up runs after an API answer at most once an hour, no cron job) and can be downloaded
  (`GET /api/files/photo-updates/:id?download=1`).
- Work log, `GET /api/care-log` ("Nhật ký công việc"): Admin, head nurse and pharmacist see
  everyone, other clinical staff their own. Edits and deletions of care records keep the
  record before and after in the audit log.
- Excel: `GET /api/export/:kind` (residents, medications, doses, vitals, beds),
  `GET /api/import/template`, `POST /api/import/preview` (file) and `POST /api/import/commit`
  (token). Admin and head nurse. `src/lib/Xlsx.php` reads and writes .xlsx with zlib and
  SimpleXML only (no zip or intl extension needed).
- Permission board "Phân quyền", `GET/PUT /api/permissions`, `POST /api/permissions/reset`
  (Admins): one switch per role and action. Defaults are `Permissions::TABLE`; changes are
  stored in `role_permissions` (migration 012) and written to the audit log. Admins always
  keep everything, relatives only the family portal; switching an action on also switches on
  what it needs. `/auth/me` sends each user's `permissions` so the client hides buttons.
- Office creates and manages staff and family accounts (`users.manage_staff`) but never
  Admin accounts. Only the Owner can delete an account (`DELETE /api/users/:id`). One never
  activated is removed outright. A used one keeps only its name, so past records still show who
  did what; its email, phone, password, photo, family links and primary-nurse duties are removed.
  Office and other Admins send the Owner a request with a reason (migration 014).
- Medicine and supplies stock "Kho thuốc & vật tư", `/api/stock/...` (migration 013):
  categories and items (pharmacist, head nurse, Admin), batches with source (family or
  center), price, lot, expiry and opening date, and a movement ledger. Office, nurses and the
  pharmacist record what comes in. A medicine linked to an item (`medications.item_id`,
  `dose_qty`) is taken from stock when a dose is recorded as given (the resident's own stock
  first, then the center's, soonest expiry first, never expired) and put back if the dose is
  corrected. Under `restockDays` (default 7) of medicine left, a restock request opens and the
  family gets an in-app message; if nobody reads it within `restockCallHours` (default 24) the
  nurse phones and records the call. Center stock uses each item's minimum. Settings are saved
  with the room settings (Admin). An hourly check runs after API answers (no cron).

## Folders

| Folder | What it is | Public? |
| --- | --- | --- |
| `public/` | `.htaccess` (sends `/api/...` to PHP and every other page to React), `api/index.php`, the first-setup page. The React build is copied here. | yes |
| `src/` | The API: `lib/` (router, validation, database, sign-in), `routes/`, `services/`, `models/`, `validators/`. `config.php` lives here. | no |
| `uploads/` | Photos. Only served through `/api/files/...`, after a permission check. | no |
| `var/` | Rate-limit counters, the photo clean-up time, import previews (kept 1 hour). | no |

`src/`, `uploads/` and `var/` each carry a deny-all `.htaccess` as a second guard, but on
the server they go outside `public_html`.

## Run it locally

```bash
cp server-php/src/config.example.php server-php/src/config.php   # fill in the local database
cd client && npm run build && cp -R dist/. ../server-php/public/ && cd ..
cd server-php && php -S localhost:8000 dev-router.php
```

Environment variables override `config.php` (same names as the Node `.env`: `DB_HOST`,
`DB_USER`, `JWT_SECRET`, `CLIENT_URL`, `UPLOAD_DIR`, `SMTP_HOST`...).

## Try the package in XAMPP first (Windows)

The upload package runs the same way in XAMPP, at http://localhost. On `localhost` the
`.htaccess` skips the HTTPS redirect and HSTS, so nothing else needs changing.

1. XAMPP 8.1 or newer. In `C:\xampp\php\php.ini` make sure `extension=gd` has no `;` in
   front. Start Apache and MySQL.
2. Move what is in `C:\xampp\htdocs` to another folder (the app must be at the top of
   the site). Copy the **contents** of the package's `public` folder into `htdocs`, and the
   `ec-rms-app` folder to `C:\xampp\ec-rms-app` (next to `htdocs`).
3. phpMyAdmin: create an empty database (e.g. `ec_rms_test`, utf8mb4_unicode_ci) and import
   `install.sql` into it.
4. Copy `ec-rms-app\src\config.example.php` to `config.php` and set `env` to
   `'development'` (plain http needs non-Secure cookies), `client_url` to
   `'http://localhost'`, the database (`root`, empty password, the new name), a
   `jwt_secret` and a `setup_token`.
5. Open http://localhost/setup.html, create the Owner, open the link, choose a password.

Restore `htdocs` afterwards. The test database is separate from the live one; nothing in it
is uploaded.

## Tests

```bash
php server-php/tests/run.php                 # unit checks, no database
python3 server-php/tests/parity/parity.py    # PHP and Node side by side (both running)
```

For the side-by-side check, run both servers on one test database `ecphp` with the same
`JWT_SECRET` (Node on port 4200, PHP on 8000). `tests/parity/resetdb.sh` reloads the
schema and the demo data before each run. Each file in `tests/parity/steps/` is a list of
`[user email, method, path, body]` requests; every answer from PHP must equal Node's.

## Deploying to DirectAdmin (no SSH needed)

1. **Build the package** (on any computer with Node 22+): `bash server-php/tools/build.sh`.
   It makes `build/ec-rms-php.zip` with three parts: `public/`, `ec-rms-app/` and `install.sql`.
2. **Subdomain**: DirectAdmin > Subdomain Management > add `app`. Its folder is
   `domains/<domain>/public_html/app`.
3. **HTTPS**: DirectAdmin > SSL Certificates > Let's Encrypt, include `app.<domain>`.
4. **PHP version**: DirectAdmin > Select PHP version: 8.1 or newer, with `pdo_mysql`, `gd`,
   `mbstring` and `exif` ticked.
5. **Database**: DirectAdmin > MySQL Management > create a new database and user (do not
   reuse the WordPress one). In phpMyAdmin, choose the new database > Import > `install.sql`.
   It creates the tables and the center's 13 rooms and 40 beds; no people.
6. **Upload** with File Manager: the contents of `public/` into `public_html/app`, and the
   `ec-rms-app` folder into `domains/<domain>/` (next to `public_html`, not inside it).
7. **Config**: in `ec-rms-app/src`, copy `config.example.php` to `config.php` and fill in the
   database, a long random `jwt_secret`, `client_url` (`https://app.<domain>`), the SMTP
   mailbox, and a temporary `setup_token` (20+ random characters).
8. **First admin**: open `https://app.<domain>/setup.html`, enter the setup token, name and
   email. Open the link it shows and choose a password. This is the Owner account.
   Then set `'setup_token' => ''` in `config.php` again: the setup page stops working.
9. **Backups**: DirectAdmin > Create/Restore Backups, daily, including the database and
   `ec-rms-app/uploads`. Keep a copy off the server.

If the Owner is ever locked out, put a setup token back in `config.php` and use the second
form on `setup.html`: it gives a new password link for the Owner. Remove the token after.

Updating later: build again and upload `public/` and `ec-rms-app/src` (keep `config.php`,
`uploads/` and `var/`). Database changes come as files in `database/migrations/`, run once
in phpMyAdmin.
