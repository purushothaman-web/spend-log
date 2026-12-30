# SpendLog API Reference

Base URL (Production): `https://spendlog-web.vercel.app/api`  
All `/api/*` responses include `Cache-Control: private, no-store`.

## Health

- `GET /api/health` — Public. Pings MongoDB (`pingDatabase()`). Returns `200 { "ok": true }` or `503 { "ok": false }`.

## Response Envelopes

Success:
```json
{ "data": { ... }, "meta": { "requestId": "..." } }
```
Error:
```json
{ "error": { "code": "VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | RULE_VIOLATION | UNAVAILABLE | INTERNAL_ERROR", "message": "...", "retryable": false } }
```

## Versioned Endpoints (`/api/v1/*`)

| Prefix | Authentication | Key Endpoints |
| :--- | :--- | :--- |
| `/api/v1/auth` | Mixed (Public login/register/verify/reset; `Bearer` for `/me`, `/sessions`, `/2fa/*`, `/account`) | `POST /register`, `GET /verify-email/:token`, `POST /resend-verification`, `POST /login`, `POST /refresh`, `POST /logout`, `POST /forgot-password`, `POST /reset-password`, `POST /google`, `POST /google/link`, `POST /google/unlink`, `GET /providers` (public), `GET /sessions`, `DELETE /sessions/:id`, `DELETE /account` |
| `/api/v1/workspaces` | Required | `GET /`, `POST /`, `PATCH /:id` (revision-checked) |
| `/api/v1/demo` | Required | `POST /enable`, `POST /reset`, `POST /exit` |
| `/api/v1/accounts` | Required | `GET /`, `POST /`, `PATCH /:id`, `POST /:id/reconcile`, `POST /:id/archive` |
| `/api/v1/transactions` | Required | `GET /` (paginated/filtered), `POST /` (supports `Idempotency-Key`), `PATCH /:id` (optimistic revision), `DELETE /:id` (soft delete), `POST /:id/restore` |
| `/api/v1/merchants` | Required | `GET /` (totals, visit counts, average ticket) |
| `/api/v1/rules` | Required | `GET /`, `POST /`, `POST /preview`, `DELETE /:id` |
| `/api/v1/imports` | Required | `POST /preview`, `POST /commit`, `POST /:batchId/rollback` |
| `/api/v1/contacts` | Required | `GET /`, `POST /`, `POST /:id/settle` |
| `/api/v1/net-worth` | Required | `GET /`, `POST /assets`, `POST /assets/:id/snapshots` |
| `/api/v1/attachments` | Required | `POST /` (base64 PNG/JPEG/WEBP, max 2 MB), `GET /:id` |
| `/api/v1/budgets` | Required | `GET /`, `POST /`, `PATCH /:id` |
| `/api/v1/goals` | Required | `GET /`, `POST /`, `POST /:id/contribute` |
| `/api/v1/schedules` | Required | `GET /`, `POST /`, `POST /:id/confirm`, `POST /:id/skip`, `POST /:id/pause`, `POST /:id/reschedule`, `POST /:id/cancel` |
| `/api/v1/credit-loans` | Required | `GET /`, `POST /`, `GET /:id/schedule` |
| `/api/v1/calendar` | Required | `GET /` (posted transactions + planned schedule events) |
| `/api/v1/cycle-closes` | Required | `GET /`, `POST /close`, `POST /:id/reopen` |
| `/api/v1/forecasts` | Required | `GET /`, `POST /simulate`, `POST /scenarios`, `DELETE /scenarios/:id` |
| `/api/v1/reports` | Required | `GET /summary`, `GET /health-score`, `GET /export` |
| `/api/v1/inbox` | Required | `GET /`, `POST /:id/dismiss`, `POST /:id/resolve` |
| `/api/v1/assistant` | Required | `POST /query` (question, workspaceId and optional useGemini boolean, returns calculated answer, cited records and nullable explanation) |
| `/api/v1/sync` | Required | `GET /bootstrap`, `POST /push`, `GET /pull` |
| `/api/v1/backups` | Required | `POST /export` (AES-256-GCM encrypted), `POST /restore-preview` |
| `/api/v1/notifications` | Required | `GET /preferences`, `PATCH /preferences` |

> Legacy `/api/auth`, `/api/expenses`, `/api/income`, and `/api-docs` routes are blocked (`404` JSON) in Vercel production via `api/index.js`. No platform `/admin` endpoints exist.
