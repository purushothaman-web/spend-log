# SpendLog Architecture

## System Overview

SpendLog is a monorepo personal finance web application deployed to a single Vercel project (`spendlog-web`) backed by MongoDB Atlas (`spendlog-db`, database `spendlog`).

- **Frontend (`client/`)**: React 18, Vite 6, TypeScript, Tailwind CSS, Chart.js (`react-chartjs-2`), jsPDF, SheetJS (`xlsx`), PapaParse, `pdfjs-dist` (web worker for statement PDF parsing).
- **Backend (`backend/`)**: Node.js 24, Express 4, TypeScript (`backend/src/`), Mongoose 8, Zod, Nodemailer, `otpauth`, `google-auth-library`.
- **Shared Packages (`packages/`)**:
  - `@spendlog/contracts`: TypeScript DTOs, API response envelopes (`ApiSuccess`, `ApiError`), error codes, and domain enums.
  - `@spendlog/finance`: Pure deterministic minor-unit (`BigInt`) financial engine, Indian currency formatting, calendar/schedule clamping, loan amortization, MAD anomaly detection, forecasting, health score, Tanglish smart-entry parser, and CSV/import deduplication.
- **Serverless Adapter (`api/index.js`)**: Vercel Function entry point importing compiled `backend/dist/app.js`, `backend/dist/db/mongo.js`, and `backend/dist/services/mailer.js`.

## Request Lifecycle (Production)

1. Browser requests `/` or any SPA route (`/login`, `/transactions`, `/planning/budgets`, etc.) → Vercel serves static assets from `client/dist/` or rewrites non-API routes to `/index.html`.
2. Browser calls same-origin `/api/v1/...` with `Authorization: Bearer <accessToken>` and `credentials: 'include'` (`HttpOnly` `refreshToken` cookie).
3. Vercel rewrites `/api/(.*)` to `api/index.js`.
4. `api/index.js` sets `Cache-Control: private, no-store`, rejects non-`/api/health` and non-`/api/v1/*` paths with `404` JSON, checks SMTP availability for email-sending auth routes, ensures `connectToDatabase()` is connected, and delegates to `createApp()`.
5. On `401`, `client/src/lib/apiClient.ts` performs single-flight token refresh against `POST /api/v1/auth/refresh` and retries once.

## MongoDB Connection Reuse

`backend/src/db/mongo.ts` caches both the Mongoose instance and any in-flight connection promise on `globalThis.__spendlogMongoose` (`maxPoolSize: 5`, `minPoolSize: 0`, `serverSelectionTimeoutMS: 9000`, `dbName: 'spendlog'`). Failed connection attempts reset the cached promise so subsequent invocations can recover.

## Android client

The [Android client](android/README.md) reads encrypted Room data, queues supported changes, and uses WorkManager to synchronize through the shared Express API. The Web and Android clients use the same account and workspace IDs. Android builds and signing run separately from Vercel.
