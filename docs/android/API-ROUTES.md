# Backend route index

Snapshot of main at 06e2553. Prefix paths with /api/v1. GET /api/health sits outside that prefix. Open the handler before building a DTO. Registration alone does not prove that the handler persists or synchronizes its result.

## [accounts](../../backend/src/routes/v1/accounts.ts)

- GET /accounts
- POST /accounts
- PATCH /accounts/:id
- POST /accounts/:id/reconcile

## [assistant](../../backend/src/routes/v1/assistant.ts)

- POST /assistant/query

## [attachments](../../backend/src/routes/v1/attachments.ts)

- POST /attachments
- GET /attachments/:id

## [auth](../../backend/src/routes/v1/auth.ts)

- GET /auth/providers
- POST /auth/register
- GET /auth/verify-email/:token
- POST /auth/resend-verification
- POST /auth/login
- POST /auth/google
- POST /auth/google/link
- POST /auth/google/unlink
- POST /auth/refresh
- POST /auth/logout
- POST /auth/forgot-password
- POST /auth/reset-password
- GET /auth/me
- PATCH /auth/profile
- POST /auth/2fa/setup
- POST /auth/2fa/verify
- POST /auth/2fa/disable
- GET /auth/sessions
- DELETE /auth/sessions/:id
- DELETE /auth/account

## [backups](../../backend/src/routes/v1/backups.ts)

- POST /backups/export
- POST /backups/restore
- POST /backups/selective-delete

## [budgets](../../backend/src/routes/v1/budgets.ts)

- GET /budgets
- POST /budgets
- GET /budgets/allocations
- POST /budgets/allocations
- GET /budgets/challenges
- POST /budgets/challenges

## [calendar](../../backend/src/routes/v1/calendar.ts)

- GET /calendar

## [contacts](../../backend/src/routes/v1/contacts.ts)

- GET /contacts
- POST /contacts
- POST /contacts/:id/settle

## [creditLoans](../../backend/src/routes/v1/creditLoans.ts)

- GET /credit-loans
- POST /credit-loans/amortization

## [cycleClose](../../backend/src/routes/v1/cycleClose.ts)

- GET /cycle-closes
- POST /cycle-closes
- POST /cycle-closes/:id/reopen

## [demo](../../backend/src/routes/v1/demo.ts)

- POST /demo/seed-or-reset
- DELETE /demo

## [forecasts](../../backend/src/routes/v1/forecasts.ts)

- POST /forecasts/simulate
- GET /forecasts/scenarios
- POST /forecasts/scenarios
- POST /forecasts/scenarios/:id/duplicate
- DELETE /forecasts/scenarios/:id
- GET /forecasts/snapshots
- POST /forecasts/snapshots

## [goals](../../backend/src/routes/v1/goals.ts)

- GET /goals
- POST /goals
- POST /goals/:id/contribute

## [imports](../../backend/src/routes/v1/imports.ts)

- GET /imports
- POST /imports/preview
- POST /imports/commit
- POST /imports/:batchId/rollback

## [inbox](../../backend/src/routes/v1/inbox.ts)

- GET /inbox
- POST /inbox/resolve

## [merchants](../../backend/src/routes/v1/merchants.ts)

- GET /merchants

## [netWorth](../../backend/src/routes/v1/netWorth.ts)

- GET /net-worth
- POST /net-worth/valuations

## [notifications](../../backend/src/routes/v1/notifications.ts)

- GET /notifications/preferences
- PATCH /notifications/preferences

## [reports](../../backend/src/routes/v1/reports.ts)

- GET /reports
- GET /reports/health

## [rules](../../backend/src/routes/v1/rules.ts)

- GET /rules
- POST /rules
- POST /rules/preview
- DELETE /rules/:id

## [schedules](../../backend/src/routes/v1/schedules.ts)

- GET /schedules
- POST /schedules
- POST /schedules/:id/occurrences
- PATCH /schedules/:id

## [sync](../../backend/src/routes/v1/sync.ts)

- GET /sync/bootstrap
- POST /sync/push
- GET /sync/pull

## [transactions](../../backend/src/routes/v1/transactions.ts)

- GET /transactions
- POST /transactions
- PATCH /transactions/:id
- DELETE /transactions/:id
- POST /transactions/:id/restore
- GET /transactions/history/revisions

## [workspaces](../../backend/src/routes/v1/workspaces.ts)

- GET /workspaces
- POST /workspaces
- PATCH /workspaces/:id
