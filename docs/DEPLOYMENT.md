# SpendLog Production Deployment Guide (GitHub + Vercel)

This document describes the production deployment architecture, Vercel configuration, environment variables, GitHub connection steps, and operational runbooks for **SpendLog** (`https://spendlog-web.vercel.app`).

---

## A. Architecture

SpendLog deploys as a single Vercel project (`spendlog-web`) from the repository root:

```text
GitHub Repository (push to main)
        │
        ▼
Vercel Native Git Integration (spendlog-web)
        ├── Static Frontend (client/dist) ──► React 18 + Vite + TypeScript (Manrope, Light Theme)
        └── Serverless API (api/index.js) ──► Express (backend/dist) + @spendlog/contracts + @spendlog/finance
                                                    │
                                                    ▼
                                          MongoDB Atlas (spendlog-db / spendlog, Mumbai bom1)
```

- **Frontend (`client/`)**: Built with Vite into `client/dist/`. Uses same-origin relative API paths (`/api/v1/...`) via `client/src/lib/apiClient.ts` when `VITE_API_BASE_URL` is unset.
- **Backend (`backend/`)**: TypeScript Express application compiled to `backend/dist/`. `createApp()` in `backend/src/app.ts` is the single source of truth for middleware, validation, and `/api/v1/*` routes.
- **Shared Packages (`packages/contracts`, `packages/finance`)**: Workspace packages built before `backend` and `client`.
- **Serverless Entry (`api/index.js`)**: Imports the compiled `createApp`, `connectToDatabase`, `pingDatabase`, and `isSmtpConfigured` modules once per cold start, reuses the cached Mongoose connection across warm invocations, enforces `Cache-Control: private, no-store` on all `/api/*` responses, and blocks legacy non-v1 routes (`/api/auth`, `/api/expenses`, `/api/income`, `/api-docs`) in production.
- **MongoDB Connection (`backend/src/db/mongo.ts`)**: Caches both the Mongoose connection and pending connection promise on `globalThis.__spendlogMongoose`, connects to database `spendlog` (`MONGODB_DB_NAME` default) using `MONGODB_URI` (or `MONGO_URI` locally) with `maxPoolSize: 5` and `serverSelectionTimeoutMS: 9000`.
- **Authentication Flow**: Short-lived JWT access tokens (`15m`, `Authorization: Bearer ...`) paired with `HttpOnly`, `SameSite=Strict`, `Secure` (in production) `7d` refresh cookies stored in `SessionModel`.
- **Local Development vs Production**:
  - Locally, `backend/server.js` runs `app.listen(PORT)` and Vite proxies `/api` to `http://localhost:5000`.
  - In Vercel production, `api/index.js` handles `/api/*` serverless requests without calling `app.listen()`, and `vercel.json` serves static assets and SPA routes from `client/dist`.

---

## B. Local Setup

### Prerequisites
- **Node.js**: `24.x` (matches `engines.node` in `package.json` and `.github/workflows/ci.yml`).

### Installation & Build
```bash
npm ci
npm --prefix backend ci
npm --prefix client ci
npm run build
```

### Environment Configuration
1. Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI` (or `MONGO_URI`), `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL=http://localhost:5173`, and `CORS_ORIGIN=http://localhost:5173`.
2. Copy `client/.env.example` to `client/.env` (leave `VITE_API_BASE_URL=` empty to use Vite's `/api` proxy).

### Development Startup
```bash
# Terminal 1 (Backend, after npm run build)
npm --prefix backend start

# Terminal 2 (Frontend)
npm --prefix client run dev
```

### Verification Commands
```bash
npm run lint
npm run typecheck
npm run test:unit
npm run build
npm run verify:deployment
npm run verify:docs
```

### Common Local Errors
- **`Mongod internal error (fassert() failure)` during `npm run test:unit` on Windows**: `mongodb-memory-server` writes WiredTiger temp files to `%TEMP%`. Ensure the drive hosting `%TEMP%` has at least ~500 MB free, or set `TEMP`/`TMP` to a drive with sufficient space.
- **`Missing required file: backend/dist/app.js` in `verify:deployment`**: Run `npm run build` before `npm run verify:deployment`.

---

## C. Existing Vercel Project Configuration (`spendlog-web`)

Dashboard: `https://vercel.com/frontendexplorer-temps-projects/spendlog-web`

| Setting | Value | Managed By |
| :--- | :--- | :--- |
| Project Name | `spendlog-web` | Vercel Dashboard (existing) |
| Root Directory | `.` (repository root) | Vercel Dashboard |
| Framework Preset | `Other` (or `Vite`; `vercel.json` overrides build/output) | Vercel Dashboard |
| Node.js Version | `24.x` | `package.json` (`engines.node`) & Vercel Dashboard |
| Production Branch | `main` | Vercel Dashboard (Settings -> Git) |
| Install Command | `npm ci && npm --prefix backend ci && npm --prefix client ci` | `vercel.json` |
| Build Command | `npm run build` | `vercel.json` |
| Output Directory | `client/dist` | `vercel.json` |
| Function Region | `bom1` (Mumbai, matches `spendlog-db`) | `vercel.json` |
| Function Max Duration | `10` seconds (`api/index.js`) | `vercel.json` |
| API Rewrite | `/api/(.*)` -> `/api/index` | `vercel.json` |
| SPA Fallback | `/((?!api/|assets/).*)` -> `/index.html` | `vercel.json` |

---

## D. GitHub Connection Instructions

Do **not** delete or recreate the `spendlog-web` Vercel project. Follow these steps to switch it from manual CLI packaging to automatic GitHub deployments:

1. Review all local changes in `D:\Purushothaman\git\personal\spend-log` (`git status` / `git diff`).
2. Stage and commit your changes to your local branch (and merge/push to `main` on GitHub).
3. Push `main` to your GitHub repository.
4. Open the existing `spendlog-web` project in the Vercel Dashboard (`https://vercel.com/frontendexplorer-temps-projects/spendlog-web`).
5. Navigate to **Settings → Git**.
6. Click **Connect Git Repository** and select your GitHub repository.
7. Under **Production Branch**, ensure **`main`** is selected.
8. Under **Settings → Build and Deployment**, confirm **Root Directory** is empty / `.` (repository root) and **Node.js Version** is **24.x**. (`vercel.json` supplies the install command, build command, output directory, and rewrites.)
9. Under **Settings → Domains** and **Integrations**, verify `spendlog-web.vercel.app` and the existing MongoDB Atlas (`spendlog-db`) integration remain attached.
10. Trigger a deployment (or push a commit to `main`) and verify the first Git-based production deployment succeeds. Every subsequent push to `main` will deploy automatically, and pull requests will create isolated Preview deployments.

> **Preview Environments**: In **Settings → Environment Variables**, ensure `MONGODB_URI` for **Preview** is either left unset or pointed to a separate non-production database so pull-request previews never write to the production `spendlog` database.

---

## E. Environment Configuration

| Variable | Scope | Side | Required | Provisioned in Vercel Prod | Notes / Missing Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `MONGODB_URI` | Secret | Backend | Yes | Yes (Marketplace integration) | Production Atlas URI; `/api/health` returns `503` if missing |
| `MONGODB_DB_NAME` | Public | Backend | Optional | No (defaults to `spendlog`) | Overrides target DB name (`spendlog`) |
| `JWT_SECRET` | Secret | Backend | Yes | Yes | Signs 15m access tokens |
| `JWT_REFRESH_SECRET` | Secret | Backend | Yes | Yes | Signs 7d refresh tokens |
| `NODE_ENV` | Public | Backend | Auto (`production`) | Yes (Vercel sets automatically) | Controls `Secure` cookie flag & error stack redaction |
| `FRONTEND_URL` | Public | Backend | Optional | Recommended for custom domains | Defaults to `https://$VERCEL_PROJECT_PRODUCTION_URL` or `$VERCEL_URL` |
| `CORS_ORIGIN` | Public | Backend | Optional | Recommended if multi-origin | Comma-separated origins; defaults to `FRONTEND_URL` / Vercel origin |
| `MAIL_HOST` | Public | Backend | Required for email auth | Manual setup required | If missing, `/register`, `/forgot-password`, `/resend-verification` return `503` |
| `MAIL_PORT` | Public | Backend | Optional (`587`) | Manual setup required | `465` uses implicit TLS; `587` uses STARTTLS |
| `MAIL_USER` | Secret | Backend | Required for email auth | Manual setup required | SMTP username |
| `MAIL_PASS` | Secret | Backend | Required for email auth | Manual setup required | SMTP password / app password |
| `MAIL_FROM` | Public | Backend | Required for email auth | Manual setup required | Verified sender address |
| `GOOGLE_CLIENT_ID` | Public | Backend | Optional | Manual setup if using Google login | Required for `POST /api/v1/auth/google` ID token verification |
| `VITE_API_BASE_URL` | Public | Frontend | Optional | Leave unset in Vercel | Empty uses same-origin `/api/v1/...` |

---

## F. External Service Setup

1. **SMTP (`MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM`)**:
   - Configure a transactional SMTP provider (e.g., Resend SMTP, Brevo, Postmark, or Gmail App Password) in **Vercel → Settings → Environment Variables** for **Production**, then redeploy.
   - Without SMTP configured, registration, email verification resend, and password reset return `503` instead of silently creating unverified accounts.
2. **Google OAuth (`GOOGLE_CLIENT_ID`)**:
   - Create a Web application OAuth client in Google Cloud. Set GOOGLE_CLIENT_ID in Vercel Production. The browser fetches the public ID at runtime. No OAuth client secret is needed.
   - Add `https://spendlog-web.vercel.app` (and any custom domain) to Authorized JavaScript Origins in Google Cloud Console.
   - For local use authorize http://localhost:5173 separately. After deployment, test sign-in and registration. Existing password accounts link their matching Google email in Settings → Security. Two-factor protection applies to both methods.
3. **AI Assistant**:
   - Set GEMINI_API_KEY as a sensitive Production variable using a dedicated key from Google AI Studio restricted to the Gemini API. Never prefix it with VITE_. GEMINI_MODEL defaults to gemini-3.1-flash-lite. Review provider terms and quota before enabling.
   - Redeploy after configuring either integration. Without a key the assistant still calculates the answer. Each opt-in request sends a fixed educational topic only. Questions, balances and individual transactions stay in SpendLog. A four-second timeout or unusable response leaves the ledger result intact.
   - Verify the public GET /api/v1/auth/providers response includes only the public Google client ID and Gemini availability flag. Verify both provider flows using authorized test accounts.

---

## G. Post-Deployment Verification Checklist

- [ ] `GET https://spendlog-web.vercel.app/` loads the SpendLog React UI (Manrope font, 04A logo, light theme) with 0 console errors.
- [ ] Direct navigation & browser refresh on `/login`, `/register`, `/forgot-password`, and `/transactions` load the SPA (`200`), not a Vercel 404.
- [ ] `GET https://spendlog-web.vercel.app/api/health` returns `200` `{ "ok": true }` with `Cache-Control: private, no-store`.
- [ ] `GET https://spendlog-web.vercel.app/api/v1/accounts` (unauthenticated) returns `401` JSON (not `index.html`).
- [ ] `GET https://spendlog-web.vercel.app/api/nonexistent` returns `404` JSON `{ "error": { "code": "NOT_FOUND", ... } }`.
- [ ] Register, verify email, login, refresh session, forgot/reset password work (after SMTP is configured).
- [ ] Dashboard, transactions, accounts, budgets, goals, reports, CSV/PDF export, statement import, and receipt attachments (<= 2 MB) work end-to-end.
- [ ] Mobile viewport layout is responsive and Vercel Function logs show no unhandled exceptions.

---

## H. Troubleshooting

- **Build fails with missing `@spendlog/contracts` or `@spendlog/finance`**: Confirm `buildCommand` is `npm run build` (which builds `packages/*` before `backend` and `client`).
- **API returns `index.html` instead of JSON**: Verify `vercel.json` has `/api/(.*)` -> `/api/index` listed *before* the SPA fallback rewrite.
- **SPA route returns 404 on refresh**: Verify `outputDirectory` is `client/dist` and the SPA rewrite `/((?!api/|assets/).*)` -> `/index.html` is active.
- **MongoDB connection timeouts**: Verify `MONGODB_URI` is present in Vercel Production env vars, `regions` is `bom1`, and Atlas Network Access permits Vercel connections.
- **CORS or Cookie refresh failures**: Ensure `FRONTEND_URL` / `CORS_ORIGIN` match the exact HTTPS origin (`https://spendlog-web.vercel.app`) and requests are same-origin.
- **Serverless limits (Vercel Hobby)**:
  - Request/response body limit is **4.5 MB** (receipt attachments are capped at 2 MB base64, well within limits; very large CSV/JSON backups should stay under ~3 MB).
  - Execution timeout is **10s** (`maxDuration: 10`).
  - `express-rate-limit` uses an in-memory store, which is per-serverless-instance and resets on cold starts. If strict global rate limiting is needed later, add a distributed store (e.g., Redis/Upstash).

---

## I. Rollback

If a GitHub-triggered deployment introduces an issue:
1. Open **Vercel Dashboard → `spendlog-web` → Deployments**.
2. Locate the previous working production deployment (including the prior CLI deployment).
3. Open its `...` menu and select **Promote to Production** for instant rollback.

> **Important**: Rolling back the application deployment in Vercel does **not** automatically revert any MongoDB schema changes or data writes performed in the `spendlog` database.
