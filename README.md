# EC-RMS: Elderly Center Resident Management System

A web app for an elderly care center to manage residents' care records, with a private, read-only view for each resident's family.

**Stack:** React (Vite) + React Router · Node.js (Express) · MySQL

- Spec: [`docs/SPEC.md`](docs/SPEC.md)
- Database design and ERD: [`docs/ERD.md`](docs/ERD.md)
- Put the demo online: [`docs/DEPLOY.md`](docs/DEPLOY.md)

## Requirements

- Node.js 20 or newer (22.3 or newer to run the server tests)
- MySQL 8 (or MariaDB 10.6+), managed with phpMyAdmin or the `mysql` command line

## 1. Database

1. Create a MySQL user (for example in phpMyAdmin under **User accounts**, or in DirectAdmin under **MySQL Management**).
2. Import the schema, then the sample data:
   - **phpMyAdmin:** Import tab → choose `database/schema.sql` → Go. Then do the same with `database/seed.sql`.
   - **Command line:**
     ```bash
     mysql -u root -p < database/schema.sql
     mysql -u root -p < database/seed.sql
     ```
   `schema.sql` creates a database called `ec_rms`. If your host gives you a database with a different name, remove the `CREATE DATABASE` and `USE` lines and import into your database.
3. Give your user access to it, e.g. `GRANT ALL ON ec_rms.* TO 'ec_rms_user'@'localhost';`

The sample data is fake. Every demo account's password is `Demo@1234`:

| Email | Role |
|---|---|
| `admin@ecrms.test` | Admin, the locked Owner account |
| `office@ecrms.test` | Office: admissions, profiles, relatives; no medical records |
| `headnurse@ecrms.test` | Head nurse |
| `pharmacist@ecrms.test` | Pharmacist: edits medicines and allergies |
| `nurse@ecrms.test` | Nurse |
| `lan.nguyen@ecrms.test` | Relative (full access) |
| `hoa.le@ecrms.test` | Relative (basic access) |
| `minh.tran@ecrms.test` | Relative: sees photo updates of Trần Thị Bình, but not of Trần Văn Cường (no photo consent) |

Everyone can also sign in with their phone number instead of the email (for example Lan: `0912 000 004`). The relative `Đặng Văn Hùng` signs in with the phone number `0987 000 011` only (no email). The relative `tuan.pham@ecrms.test` is not activated yet. Open `http://localhost:5173/activate/demo-invite-token-for-tuan-pham-0001` to try the registration (activation) flow. Re-import `seed.sql` to reset. `seed.sql` imports with phpMyAdmin's default settings (foreign key checks on).

`admin2@ecrms.test` is a placeholder second Admin with no password: the Owner can change its email on the **Accounts** page and send it an activation link. Who may do what is set in one place: `server/src/config/permissions.js`.

**Upgrading an existing database without losing data:** run `database/migrations/001-roles-and-owner.sql` once (phpMyAdmin → Import). It turns Operator accounts into Nurse, marks the oldest Admin as Owner and adds the placeholder second Admin. Then run `database/migrations/002-rooms-and-beds.sql` once: it adds rooms and beds, loads the 13 rooms from the asset inventory, moves each resident's old room text onto a bed where that room exists, and lists anyone still needing a bed. Then `003-primary-nurse.sql` (primary nurse per resident), then `004-dose-checklist.sql` (daily dose checklist), then `005-phone-sign-in.sql` (sign in with a phone or email, password reset; it lists any phone number used by two accounts, which you fix before it can finish), then `006-family-notifications.sql` (notifications for families and the call log), then `007-ai-summaries.sql` (cache for AI summaries), then `008-user-photos.sql` (optional profile photos for staff and relatives), then `009-pharmacist-not-primary-nurse.sql` (the pharmacist is no longer a primary-nurse choice). If the Owner password is ever lost, run `npm run reset-owner-password` in `server/` on the machine that hosts the app.

**Older upgrades:** the photo feature added the `photo_updates` table, `residents.photo_file` and `resident_relatives.photo_consent`. Import `schema.sql` and `seed.sql` again (this resets the demo data).

## 2. Backend (`server/`)

```bash
cd server
cp ../.env.example .env     # then edit .env: DB_USER, DB_PASSWORD, JWT_SECRET
npm install
npm run seed:photos         # copies the demo photos (database/sample-photos) into the upload folder
npm run dev                 # http://localhost:4000, check http://localhost:4000/api/health
```

### `.env` settings

| Variable | What it is |
|---|---|
| `PORT` | API port (default 4000) |
| `CLIENT_URL` | Address of the React app, used for CORS and activation links |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `JWT_SECRET` | Long random string used to sign login tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | Login session length (default `8h`) |
| `INVITE_TTL_HOURS` | How long activation links stay valid (default 72) |
| `RESET_TTL_MINUTES` | How long password reset links stay valid (default 60) |
| `CENTER_PHONE` | The center's phone, shown on "Quên mật khẩu?" to people with no email |
| `CENTER_TZ` | The center's time zone (default `Asia/Ho_Chi_Minh`). Decides which day a dose belongs to and sets the database clock for the app's connections |
| `UPLOAD_DIR` | Folder for uploaded photos (default `uploads`, i.e. `server/uploads`). On a real server put it **outside** `public_html`: photos are only served through the logged-in `/api/files/...` endpoints |
| `SMTP_*` | Mail server for activation links, password reset links and "you have a new notification" emails. Optional in development: without it, links are printed in the server console |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Turns on the AI summaries (optional; without a key the AI buttons are hidden). **The free tier may only be used with the fake demo data**: Google may read and keep what is sent. Use a paid (billing-enabled) key before real residents' data goes in |

`.env` is ignored by Git. Never commit real passwords or secrets.

## 3. Frontend (`client/`)

```bash
cd client
npm install
npm run dev                 # http://localhost:5173
```

Optional: copy `client/.env.example` to `client/.env.local` to set `VITE_LOGIN_BG` (the photo behind the sign-in pages; empty = green gradient only) and `VITE_CENTER_PHONE` (support phone under the sign-in form).

In development, Vite forwards `/api` requests to `http://localhost:4000`, so start the backend first.

## Photos

- **Profile photo:** clinical staff and Admins add, replace or remove it from the photo in the resident page header. It shows on the resident list and in the family view.
- **Photo updates** (tab *Ảnh gửi gia đình*): staff post a photo with a caption, about once a week (the tab reminds them when the last photo is over a week old). The poster or an Admin can edit the caption or delete it.
- **Who sees photo updates:** only relatives with *full* access **and** photo consent on their link. Admin and Office turn consent on or off in the *Người thân* tab. Every change is in the audit log.
- Uploads: JPG, PNG or WebP up to 10 MB. The server resizes them (profile 480×480, updates max 1600 px), saves them as JPEG and drops EXIF/GPS data.

## Keeping families informed

- **Emergencies:** staff phone the family from the resident's *Liên lạc gia đình* tab (emergency contacts first) and log each call. Setting a resident to *hospital* opens that tab and sends the family a "please call the center" notification. A death is never announced by the app.
- **Notifications:** relatives see a bell with the unread count. Admin, Office and Head nurse can send a notification; weekly summaries and new photos add one automatically. Emails and the "Sao chép gửi Zalo" text never include health details.

## AI summaries (optional)

Put a Gemini key in `GEMINI_API_KEY` (from https://aistudio.google.com/apikey) and restart the server. Clinical staff then see "Tóm tắt bằng AI" and "Soạn nháp bằng AI" in a resident's **Tóm tắt** tab, and relatives see "Tóm tắt cho tôi" on their family page. Names and phone numbers are removed before anything is sent. **Use the free tier only with the fake demo data:** Google may read and keep free-tier requests. Real residents need a billing-enabled key.

## 4. Tests

```bash
cd server && npm test       # API rules: permissions, sign-in, rooms, doses, notifications, AI summaries (node:test)
cd client && npm test       # form validation and small helpers
```

The server tests mock the database, so MySQL does not need to be running.

## Project structure

```
client/     React app (features/, components/, hooks/, routes/, api/, validation/)
server/     Express API (routes → controllers → services → models, plus middlewares/ and validators/)
database/   schema.sql, seed.sql and sample-photos/ (fake demo images)
docs/       Spec, ERD (with erd.png and erd-overview.png) and the team guide
```

## Git workflow

- `main` always works. Each feature goes on its own branch (`feature/...`, `docs/...`, `fix/...`) and merges through a pull request.
- Don't commit `.env`, `node_modules/`, build output or `server/uploads/` (real photos).
