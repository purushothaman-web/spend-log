# SpendLog Features

Status legend:
- **Implemented**: Built in `client/src`, `backend/src`, and `packages/*`, and covered by local tests.
- **Implemented (Config Pending)**: Code is complete; requires Vercel/external environment configuration in production.
- **Partially Implemented**: Server or client slice exists; remaining UI/integration is pending.
- **Planned / Not Started**: Documented for future work; no implementation exists yet.

| Area | Feature | Status | Notes |
| :--- | :--- | :--- | :--- |
| Workspaces | Multi-workspace isolation, INR default, configurable currency & cycle (`calendar_month`, `salary_day`, `custom`), persona (`salaried`, `student`, `freelance`), onboarding | Implemented | `workspaces.ts`, `WorkspaceContext.tsx` |
| Auth & Email | Registration, email verification, resend verification, forgot/reset password | Implemented (Config Pending) | Requires `MAIL_HOST`, `MAIL_PORT`, `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM` in Vercel Production |
| Auth & Security | Login, JWT access + `HttpOnly` refresh cookie, active session list & remote revocation, TOTP 2FA + recovery codes, self-service account deletion | Implemented | `auth.ts`, `SecuritySettingsPage.tsx`, `ProfilePage.tsx` |
| Google Sign-In | Server-side ID token verification, link/unlink | Partially Implemented | `POST /api/v1/auth/google` implemented; requires `GOOGLE_CLIENT_ID` and client-side Google Sign-In button UI |
| Accounts | Bank, cash, credit card, wallet accounts; reconciliation adjustments; archive | Implemented | `accounts.ts`, `AccountsPage.tsx` |
| Ledger | Expense, income, own-transfer, refund, reimbursement, split costs, search, soft delete + undo, revision history, idempotency keys | Implemented | `transactions.ts`, `TransactionsPage.tsx` |
| Merchants & Rules | Merchant stats/totals, per-user merchant correction rules, custom rule preview | Implemented | `merchants.ts`, `rules.ts` |
| Imports & Receipts | CSV/XLSX/PDF statement parsing, duplicate detection, batch commit/rollback, private receipt attachments (`<= 2 MB` in MongoDB) | Implemented | `imports.ts`, `attachments.ts`, `statementParser.worker.ts` |
| People & Net Worth | Friend split balances, partial settlements (rejects over-settlement), manual assets/investments & valuation history | Implemented | `contacts.ts`, `netWorth.ts` |
| Planning | Weekly/monthly/category/rollover budgets, prioritized savings goals, recurring schedules (`confirm`, `skip`, `pause`, `reschedule`, `cancel`), credit cards & loan amortization, challenges, versioned cycle close/reopen | Implemented | `budgets.ts`, `goals.ts`, `schedules.ts`, `creditLoans.ts`, `cycleClose.ts` |
| Insights & Forecast | Multi-horizon forecast, what-if scenarios, frozen snapshots, category reports, calendar view, health score, replay, financial inbox, deterministic assistant | Implemented | `forecasts.ts`, `reports.ts`, `calendar.ts`, `inbox.ts`, `assistant.ts` (zero external AI keys) |
| Data & Sync | AES-256-GCM encrypted backup export/restore preview, selective workspace wipe, sync bootstrap/push/pull endpoints, notification preferences | Implemented | `backups.ts`, `sync.ts`, `notifications.ts` |
| Demo Mode | Resettable isolated interactive demo workspace | Implemented | `demo.ts`, `DemoSettingsPage.tsx` |
| Admin / Superadmin | Platform admin roles and UI | Removed | Intentionally removed; personal finance only |
| Native Android | Kotlin + Jetpack Compose offline-first mobile app & APK | Planned / Not Started | See [android/README.md](android/README.md) |
