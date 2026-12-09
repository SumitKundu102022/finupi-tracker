# UPI Financial Tracker (Web + FinDos Android App)

Notification-driven expense tracker. Transactions are created automatically when a payment or bank credit notification from your phone hits `POST /api/transactions/ingest-notification` (plus inline category/description editing and deletion in the web table).

```
Phone (Google Pay / PhonePe / Paytm / Super.money / CRED / Amazon Pay / bank SMS)
   └─ FinDos Android App (NotificationListenerService + WorkManager retry)
        └─ POST /api/transactions/ingest-notification   (Bearer upik_… device key)
             └─ parser → dedup → INSERT + running totals, in one DB transaction
React dashboard (JWT) ← /api/dashboard, /api/transactions, /api/config
```

## Layout

| Path | What |
|---|---|
| `backend/schema.sql` | `users`, `refresh_tokens`, `monthly_configs`, `transactions`, `device_keys` |
| `backend/src/services/parser.js` | Notification parser + categoriser (pure, unit-tested) |
| `backend/src/services/dedup.js` | 2-minute duplicate detection |
| `backend/src/services/ingest.js` | Atomic parse → dedupe → insert → balance update |
| `backend/src/services/monthlyTotals.js` | Rebuilds monthly totals inside advisory-locked transactions |
| `backend/src/routes/*` | auth, config, transactions (`ping`, `PATCH`, `DELETE`), dashboard, device keys, dev parser |
| `frontend/` | React + TypeScript + Tailwind + Recharts + QR pairing (`qrcode`) |
| `android/` | Complete **FinDos** Android Gradle project (`NotificationListenerService`, `WorkManager`, QR pairing, deep link, connection test) |
| `.github/workflows/build-findos-apk.yml` | GitHub Actions workflow to build `FinDos` APK in the cloud |

## Run locally

Requires Node 18+ and PostgreSQL 14+.

```bash
docker compose up -d                       # Postgres (or point DATABASE_URL at your own)

cd backend
cp .env.example .env                       # set two strong random JWT secrets
npm install
npm run migrate
npm test                                   # parser tests, no DB needed
npm run dev                                # API on :4000

cd ../frontend
npm install
npm run dev                                # http://localhost:5173 (proxies /api to :4000)
```

1. Sign up, then fill in the monthly setup (starting balance + weekly margin).
2. Turn on **Developer mode**, load an example in the simulator and press **Send as notification** to watch the dashboard update.
3. Under **Phone sync keys (FinDos)** create a key for your phone to get the pairing **QR code** and one-tap `findos://pair` link.
4. Smoke-test from a terminal: `DEVICE_KEY=upik_… backend/scripts/send-sample.sh`.

## Connecting a phone with FinDos (`android/`)

### Building the FinDos APK
- **With Android Studio:** Open `android/`, optionally set `FINDOS_DEFAULT_SERVER_URL` in `android/gradle.properties` to your deployed backend URL, and choose **Build → Build Bundle(s) / APK(s) → Build APK(s)** (or **Generate Signed Bundle / APK** for public release).
- **Without Android Studio (GitHub Actions):** Push this repo to GitHub and run the **Build FinDos Android APK** workflow (`.github/workflows/build-findos-apk.yml`), passing your backend URL as `default_server_url`, then download the APK artifact and host it (e.g. on GitHub Releases) and set `VITE_ANDROID_APK_URL` on Vercel.

### Pairing a phone
1. Install `FinDos` on Android and tap **Grant notification access**.
2. In the web app under **Phone sync keys (FinDos)**, create a key.
3. In **FinDos**, tap **Scan QR Code from Dashboard** (or tap **Open in FinDos** if browsing on your phone), then tap **Test connection**.
4. Disable battery optimization for FinDos if your phone aggressively kills background services.

> MacroDroid instructions remain available in `android/MACRODROID.md` if you ever want a no-build webhook fallback.

## Deploying to Render (Backend + Postgres) & Vercel (Frontend)

1. **Render (PostgreSQL + Node Web Service):**
   - Create a Postgres database and a Web Service rooted at `backend` (`npm install` build, `npm start` start).
   - Set env vars:
     - `NODE_ENV=production`
     - `DATABASE_URL=<Render Postgres URL>`
     - `DATABASE_SSL=true` (required by most managed cloud Postgres providers)
     - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (two unique 48-byte random hex strings)
     - `CORS_ORIGIN=https://your-app.vercel.app`
     - `ENABLE_DEV_SIMULATOR=false`
     - `SUPER_ADMIN_PIN=<your-secret-pin>` *(optional: protects Developer Mode in the Profile menu)*
     - `COOKIE_SAME_SITE=lax` (when using the Vercel `/api` rewrite below)
   - Run `npm run migrate` once in the Render shell (or via a release/deploy step).
2. **Vercel (Frontend):**
   - Create a project rooted at `frontend` (`npm run build`, output `dist`).
   - Copy `frontend/vercel.json.example` to `frontend/vercel.json` and replace `YOUR-RENDER-BACKEND.onrender.com` with your Render service URL so `/api/*` stays first-party (`SameSite=Lax` cookies work reliably across Chrome/Safari).
   - Optional Vercel env vars:
     - `VITE_PUBLIC_API_URL=https://your-render-backend.onrender.com` (puts the direct Render URL inside FinDos QR codes so Android doesn't hop through Vercel)
     - `VITE_ANDROID_APK_URL=https://github.com/<you>/<repo>/releases/latest/download/FinDos.apk` (shows a **Download FinDos APK** button in the web app)

## Behaviour worth knowing

- **Auth:** bcrypt (cost 12). Access JWT (15 min) kept in memory by the SPA; refresh JWT in an httpOnly cookie, stored hashed in the DB, rotated on every use, and reuse of an old token revokes all sessions.
- **Device keys:** `upik_…`, shown once, stored as SHA-256, revocable. The ingest and `/ping` endpoints accept device keys only (plus web JWT when `ENABLE_DEV_SIMULATOR=true`).
- **Atomicity:** one DB transaction per notification, category/direction edit, or delete, with a per-user advisory lock so dedup and monthly totals can't race.
- **Deduplication:** same user + type + amount within ±2 minutes is dropped when it comes from a *different* source app (UPI app vs bank SMS), or from the same app with identical text.
- **Weekly margin states:** `ok` < 80 %, `warning` 80–99 %, `exceeded` ≥ 100 % (Monday–Sunday in `APP_TIMEZONE`).
- **Privacy:** OTPs, PINs, and verification codes are filtered both on-device (`Config.kt`) and on the server (`parser.js`).

## API summary

```
POST   /api/auth/signup | signin | refresh | logout
PATCH  /api/auth/me                   Update name, email, or password
GET    /api/dashboard?month=YYYY-MM   KPIs, weekly margin, chart data, available months
GET    /api/config/current            POST /api/config   (create/update a month)
GET    /api/transactions?month&from&to&category&type&q&page&limit
PATCH  /api/transactions/:id          Edit category, description, or type
DELETE /api/transactions/:id          Delete entry & rebuild monthly totals
GET    /api/transactions/ping         Verify server + device key (FinDos Test connection)
POST   /api/transactions/ingest-notification   { app_package, title, body, received_at }
GET/POST/DELETE /api/device-keys  (+ POST /api/device-keys/:id/revoke)
POST   /api/feedback                  Submit user feedback
POST   /api/dev/verify-pin            Unlock Super Admin Developer Mode
POST   /api/dev/parse                 Dry-run notification parser (PIN / dev mode)
```
