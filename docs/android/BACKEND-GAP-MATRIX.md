# SpendLog Android — Backend Gap & Sync Matrix (Phase 07A Audit)

Baseline audited at `06e2553` against [API-ROUTES.md](API-ROUTES.md) and [API-CONTRACTS.md](API-CONTRACTS.md).

---

## 1. B1–B5 Gate Audit

| Gate | Source File(s) | Confirmed Gap | Planned Phase |
| :--- | :--- | :--- | :--- |
| **B1 · Change Coverage** | `backend/src/routes/v1/sync.ts`, `backend/src/models/v1/SyncModels.ts` | `SyncChange.entityType` only supports `transaction \| account`; `GET /sync/bootstrap` omits `budgets`, `goals`, `schedules`, `contacts`, `rules`, and full transaction fields (`targetAccountId`, `method`, `notes`, `tags`, `deletedAt`); web/import/restore mutations do not emit `SyncChange` events; `GET /sync/pull` lacks retention watermark expiry check. | **07B** |
| **B2 · Durable Commands** | `backend/src/routes/v1/sync.ts`, `SyncModels.ts` | `nextSeq()` uses non-atomic `findOne().sort({ seq: -1 }) + 1`; `POST /sync/push` only supports `transaction.create\|update\|delete`; `create` defaults missing `amountMinor` to `'100'`; `update` only mutates `merchant`/`amountMinor` and skips closed-cycle check; `delete` ignores `baseRevision`; `SyncOpReceipt` does not check payload hash on reused `operationId`; missing `account.*`, `budget.*`, `goal.*` commands. | **07B** |
| **B3 · Attachments** | `backend/src/app.ts`, `backend/src/routes/v1/attachments.ts` | Global `express.json()` defaults to `100kb`, rejecting 2 MB base64 receipt payloads (`~2.7 MB` JSON) before `attachments.ts` runs its 2 MB decoded check. | **07C** |
| **B4 · Recovery** | `backend/src/routes/v1/backups.ts` | `POST /backups/restore` returns `applied: confirm` without persisting restored accounts/transactions; `POST /backups/selective-delete` unconditionally deletes all workspace transactions without scope filters. | **07C** |
| **B5 · Assistant** | `backend/src/routes/v1/assistant.ts`, `backend/src/services/gemini.ts` | Summarizes at most 100 recent transactions; `explainTopic(intent)` sends only predefined topic keys (zero PII/amounts). Android client must disclose the 100-entry sample limit and require per-request consent for `useGemini`. | **07C** (contract) / **12** (UI) |

---

## 2. Target Sync Operation Matrix (for Phase 07B)

| Entity | Bootstrap Snapshot | Pull `entityType` | Push `kind` Commands | Revision & Conflict Guard |
| :--- | :--- | :--- | :--- | :--- |
| `transaction` | Full DTO (including `targetAccountId`, `method`, `notes`, `tags`) | `transaction` (`upsert` / `tombstone`) | `transaction.create`, `transaction.update`, `transaction.delete` | `tx.revision === baseRevision` + closed-cycle guard |
| `account` | Full DTO (`label`, `type`, `currency`, `openingBalanceMinor`, `archived`, `revision`) | `account` (`upsert` / `tombstone`) | `account.create`, `account.update`, `account.archive` | `acc.revision === baseRevision` |
| `budget` | Full DTO (`categoryId`, `period`, `limitMinor`, `rollover`, `revision`) | `budget` (`upsert` / `tombstone`) | `budget.create`, `budget.update`, `budget.delete` | `budget.revision === baseRevision` |
| `goal` | Full DTO (`name`, `targetMinor`, `savedMinor`, `priority`, `targetDate`, `revision`) | `goal` (`upsert` / `tombstone`) | `goal.create`, `goal.update`, `goal.contribute` | `goal.revision === baseRevision` |
