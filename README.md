# SpendLog

Track expenses, plan around payday and review spending across Android and the web. SpendLog uses Kotlin and Jetpack Compose on Android, React and TypeScript on the web, and a shared Express and MongoDB API.

[Open SpendLog Web](https://spendlog-web.vercel.app/) · [Android guide](docs/android/README.md) · [GitHub Releases](https://github.com/purushothaman-web/spend-log/releases)

---

## Overview

SpendLog helps individuals record daily income, expenses, transfers, and split costs with exact minor-unit (`BigInt`) arithmetic, track accounts and net worth, manage budgets, goals, and recurring bills, and run deterministic cash-flow forecasts without external AI dependencies.

- **Branding**: SpendLog 04A Ribbon, local `Manrope` typography, light theme only.
- **Deployment**: Single Vercel project (`spendlog-web`) serving the static React frontend and Express serverless API (`/api/v1/*`) backed by MongoDB Atlas (`spendlog-db`).
- Android 10+ uses a signed APK. Version 1.0.0 is a local release candidate pending publication. See [installation and update instructions](docs/android/RELEASE.md).

## Android

Sign in with your SpendLog account. Add an expense, review suggested entries from Google Pay or PhonePe, or capture a receipt. Supported edits queue on the device while offline. Check Sync Center before switching devices.

The Android client imports CSV statements. Receipt photos stay on the device and are excluded from portable backups. [See the interface prototype](docs/android/reference/SpendLog-Android.html) or [build the app locally](docs/android/SETUP.md).

---

## Web and API features

- **Accounts & Ledger**: Bank, cash, credit card, and wallet accounts; income, expenses, own-transfers, refunds, reimbursements, splits, soft delete with undo, revision history, and idempotency keys.
- **Imports, Rules & Receipts**: CSV/XLSX/PDF statement import preview, duplicate detection, batch rollback, per-user merchant rules, and private MongoDB-backed receipt attachments (`<= 2 MB`).
- **People & Net Worth**: Friend split balances, partial settlements (over-settlement rejected), and manual asset/investment valuation snapshots.
- **Planning**: Weekly/monthly/category/rollover budgets, prioritized savings goals, recurring schedules (`confirm`, `skip`, `pause`, `reschedule`, `cancel`), loan amortization, challenges, and versioned cycle close/reopen.
- **Insights & Deterministic Assistant**: Multi-horizon forecasts, what-if scenarios, category reports, calendar view, health score, financial inbox, and deterministic intent-based assistant.
- **Security & Data**: JWT access tokens + `HttpOnly` refresh cookies, TOTP 2FA with recovery codes, active session revocation, AES-256-GCM encrypted backup export, and self-service account deletion. *(Email verification and password reset require production SMTP environment variables; set GOOGLE_CLIENT_ID for Google Sign-In and GEMINI_API_KEY for optional educational explanations. See [provider setup](docs/DEPLOYMENT.md).)*

---

## Tech Stack

- **Frontend**: React 18, Vite 6, TypeScript, Tailwind CSS, Chart.js, jsPDF, SheetJS (`xlsx`), PapaParse, `pdfjs-dist`
- **Backend**: Node.js 24, Express 4, TypeScript, Mongoose 8, Zod, Nodemailer, `otpauth`, `google-auth-library`
- **Shared Packages**: `@spendlog/contracts`, `@spendlog/finance`
- **Hosting & CI**: Vercel (`client/dist` + `api/index.js`), MongoDB Atlas (`spendlog`), GitHub Actions

---

## Repository Structure

```text
spend-log/
├── api/                     # Vercel serverless entry point (api/index.js)
├── backend/                 # Express API, Mongoose models, migrations, integration tests
├── client/                  # React + Vite + TypeScript frontend
├── packages/
│   ├── contracts/           # Shared TypeScript DTOs and error contracts
│   └── finance/             # Shared deterministic minor-unit financial engine
├── scripts/                 # Deployment and documentation verification scripts
├── tests/                   # End-to-end acceptance test suites
├── android/                 # Native app, Gradle wrapper, tests and Room schemas
├── docs/                    # Product, API and Android guides
├── .github/workflows/       # GitHub Actions CI quality gate
├── vercel.json              # Vercel build, region (bom1), headers, and rewrites
└── package.json             # Root workspace scripts and Node.js 24.x engine
```

---

## Local Setup

### Prerequisites
- Node.js `24.x`
- MongoDB (local instance or Atlas dev database)

### 1. Install dependencies
```bash
npm ci
npm --prefix backend ci
npm --prefix client ci
```

### 2. Configure environment variables
- Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`.
- Copy `client/.env.example` to `client/.env` (leave `VITE_API_BASE_URL` empty to use Vite's `/api` proxy).

### 3. Build & run locally
```bash
npm run build
npm --prefix backend start
npm --prefix client run dev
```

### 4. Verification commands
```bash
npm run lint
npm run typecheck
npm run test:unit
npm run verify:deployment
npm run verify:docs
```

---

## Documentation

- [Documentation Index](docs/README.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Features](docs/FEATURES.md)
- [Financial Logic](docs/FINANCIAL-LOGIC.md)
- [API Reference](docs/API.md)
- [Database](docs/DATABASE.md)
- [Authentication & Security](docs/AUTHENTICATION.md)
- [Deployment Guide (GitHub + Vercel)](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
- [Design System](docs/DESIGN-SYSTEM.md)
- [Roadmap](docs/ROADMAP.md)
- [Android client](docs/android/README.md)
- [Android signing and releases](docs/android/RELEASE.md)
