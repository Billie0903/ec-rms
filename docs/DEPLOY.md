# Deploying the demo (Railway)

This puts the whole app (React + Express + MySQL) online at a public `https://…up.railway.app`
address with the **fake demo data** from `seed.sql`. It is for the class demo only: do not enter
real residents here (the servers are abroad and the demo password is public).

One service runs everything: `npm run build` at the repository root builds the React app into
`client/dist`, and in production Express serves it next to `/api`. On the first start, the server
imports `schema.sql` and `seed.sql` into the empty database by itself (`DB_AUTO_SETUP=true`).

Railway's free trial gives a one-time $5 credit for 30 days, no card needed. Sign in with GitHub so
the trial is verified.

## Steps (about 10 minutes)

1. Go to https://railway.com, **Login with GitHub**.
2. **New Project → Deploy from GitHub repo →** `Billie0903/ec-rms`. Railway starts a first build; it
   will fail until the variables below are set. That's fine.
3. In the same project: **+ Create → Database → MySQL**. Wait until it shows *Online*.
4. Open the **ec-rms** service → **Variables → Raw Editor**, paste this, then fill in the three
   blanks (the `${{MySQL.…}}` parts are filled in by Railway itself):

   ```
   NODE_ENV=production
   DB_HOST=${{MySQL.MYSQLHOST}}
   DB_PORT=${{MySQL.MYSQLPORT}}
   DB_USER=${{MySQL.MYSQLUSER}}
   DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
   DB_NAME=${{MySQL.MYSQLDATABASE}}
   DB_AUTO_SETUP=true
   DEMO_SEED=true
   JWT_SECRET=<any long random text, 40+ characters>
   CLIENT_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}
   CENTER_TZ=Asia/Ho_Chi_Minh
   CENTER_PHONE=0965 319 566
   GEMINI_API_KEY=<optional: your key, for the AI summaries>
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=<optional: the Gmail you use locally>
   SMTP_PASSWORD=<optional: its app password>
   SMTP_FROM="EC-RMS <same gmail address>"
   ```

   Leave the optional ones out if you don't need them: AI buttons hide without a key, and reset
   links show on screen without SMTP.
5. **Settings → Networking → Generate Domain**. Port: `8080` if asked (Railway sets `PORT`).
6. **Deployments → Redeploy** (or it redeploys by itself after the variables change). In
   **Deploy Logs** you should see `Importing schema.sql…`, `Importing seed.sql…`, then
   `EC-RMS API listening`.
7. Open the domain and sign in as `admin@ecrms.test` / `Demo@1234` (all demo accounts are in the
   README).

The sign-in background photo comes from `VITE_LOGIN_BG`, which is read at build time. To show it,
add `VITE_LOGIN_BG=https://saomainoibai.com/wp-content/uploads/2026/10/DKH_1763-1536x1016.jpg` and
`VITE_CENTER_PHONE=0965 319 566` to the same variables and redeploy.

## Good to know

- **Restarts keep the data.** The import only runs while the database is empty.
- **Reset the demo data:** in the MySQL service, **Data** tab, delete the tables (or the whole
  database service and create a new one), then redeploy.
- **Uploaded photos** are kept on the service's disk, which Railway wipes on each deploy. The demo
  photos are copied back on every start. To keep uploads, add a **Volume** to the service mounted at
  `/app/server/uploads`.
- **Every push to `main` redeploys** automatically.
- When the $5 trial credit ends, the service stops; upgrade to Hobby to keep it running.

## Without Railway

Any host that runs Node 22 and gives you a MySQL database works the same way: build command
`npm run build`, start command `npm start`, the variables above with that host's database details.
