# Android and Express integration contract

Baseline main `06e2553`. [Registered handlers](API-ROUTES.md) were inventoried from [app mounts](../../backend/src/app.ts) and the route modules. This is a source review, not a production test. Changes below are proposed work. Do not assume missing APIs exist.

## Transport and session

- Configure one HTTPS origin per build. Production reference `https://spendlog-web.vercel.app/api/v1/`. Use isolated development and staging data. Health is outside the version prefix. No MongoDB, SMTP, OAuth secret or Gemini key belongs in Android.
- Parse success `{data,meta}` and failure `{error:{code,message},meta}` per [middleware](../../backend/src/middleware/v1Auth.ts). Retain safe correlation metadata. Handle HTML proxy errors, timeouts, missing fields and unknown enums explicitly. Never interpret a malformed reply as an empty ledger.
- GET /auth/providers determines provider availability. Configure Android OAuth package and signing SHA-1 for debug and release separately. [Credential Manager](https://developer.android.com/identity/sign-in/credential-manager-siwg) requests the Google ID token for the server's web client ID. POST /auth/google with idToken. Link only by authenticated /auth/google/link and matching verified identity. Test unlink with a usable alternative.
- Email login and Google may return `requiresTwoFactor: true` with success status. Stay unauthenticated. Repeat the appropriate exchange with totpCode or recoveryCode. Renew expired credentials. Setup then verify before marking enabled. Show recovery codes only on issuance, never store plaintext or invent a retrieval endpoint. Handle expired verification/reset links with resend or restart. Use a verified app link only after domain association is configured, otherwise use the existing web flow and refresh status.
- Use Bearer access JWT (15 minutes) and server-issued rotating HttpOnly refresh cookie (7 days). Preserve cookie scope, expiry, Secure and deletion semantics in an encrypted OkHttp jar. One refresh per session via POST /auth/refresh. Serialize concurrent 401s and replay once only if safe. Never recurse on refresh failures. Clear credentials on revocation and gate pending edits for same-owner sign-in.
- 400/422 show field errors, 403 recheck access, 404 distinguish missing entity from empty results, 409 inspect rule/revision, 410 handle cursor reset where applicable, 413 reduce attachment, 429 back off, 5xx or connectivity loss retain pending work. Handle per-operation failures inside successful batches.

## Ordinary ledger API

Use the [transaction handler](../../backend/src/routes/v1/transactions.ts) and [shared enums](../../packages/contracts/src/enums.ts) as the validation source. GET /transactions uses workspaceId, from, toExclusive, accountId, category, kind, query, includeDeleted, limit up to 100 and cursor as supported by the handler. Freeze filters during pagination. Restart after filter changes.

Example POST /transactions, with Idempotency-Key stable across retries. Replace IDs with existing records. This illustrates the REST shape only. A single user intent must never go through both REST and sync push.

    {
      "workspaceId": "<workspace>",
      "accountId": "<source>",
      "kind": "expense",
      "amountMinor": "18000",
      "currency": "INR",
      "occurredOn": "2027-01-15",
      "merchant": "Saravana Bhavan",
      "categoryId": "food",
      "method": "upi"
    }

Positive integer string for amountMinor. Merchant length 1–120, categoryId 1–60, notes up to 500, at most 15 tags of up to 30 characters. Methods include upi, card, cash, bank_transfer, net_banking and other. Validate targetAccountId on transfers and splitContactIds for splits. Confirm support for exact custom shares before enabling. PATCH requires expectedRevision and supports merchant, categoryId, amountMinor, occurredOn, method, tags and notes. Do not drop unsupported changes. DELETE sends expectedRevision in query. Use restore and revision history routes. Respect closed periods in every write path.

## What exists and what must change

| Surface | Current starting point | Implementation gate |
|---|---|---|
| Account and identity | auth, workspaces, demo, accounts and reconcile | Verify owner isolation, offline ID mapping, archive behavior and migration retry. Keep demo segregated. |
| Transactions and contacts | Ledger list/create/edit/delete/restore/history, contacts and settle | Prove atomic effects on transfers, splits, repayments, edits and reversals. Extend missing linked operations before offering them in cloud mode. |
| Planning | budgets, allocations, challenges, goals and contributions, schedules, occurrences, calendar, cycle-closes and reopen | Enumerate supported edits, periods, rollover and status transitions. Add missing mutation and sync coverage. Test concurrent close versus edit. |
| Liabilities and projections | credit-loans list and amortization, net-worth valuations, forecast simulation, scenarios, duplication, deletion and snapshots | Amortization is a calculation. Define durable loan terms, card statement changes, repayments and revision handling where missing. Compare forecasts to local results. |
| Capture | merchants, rules preview/create/delete, inbox/resolve, attachments | Keep Android notification candidates local until reviewed. Cloud inbox is a separate source. Verify attachment ownership, download and cleanup. |
| Statements | imports preview/commit/list/rollback | Convert file formats into validated rows before preview. Verify imported records reach other clients, replay is safe and rollback preserves unrelated edits. |
| Insights | reports, health and assistant/query | Verify windows and data completeness. Derive local replay and explanations from recorded entries. |
| Device | notifications/preferences | Store device settings locally. Native permissions, widgets, alarms and listener state are Android responsibilities. |
| Backup | backups/export, restore and selective-delete | Block misleading restore success and uncontrolled deletion. See B4. |

## Phase 07 backend gates

**B1 · Change coverage.** [Current sync](../../backend/src/routes/v1/sync.ts) GET /sync/bootstrap?workspaceId=… returns a limited workspace snapshot, accounts, partial transactions and watermarkSeq. GET /sync/pull takes workspaceId and sinceSeq, reads up to 100 ordered changes and returns nextSeq. Upsert payloads are incomplete. Ordinary web mutations do not consistently emit events. Invalid cursors have a 410 path but retention expiry needs a real policy. Provide a consistent snapshot and cursor, complete versioned records or deterministic hydration, tombstones, retention boundary and coverage for every writer including web, imports and restore. Test pagination while another client writes.

**B2 · Durable commands.** POST /sync/push currently accepts workspaceId and up to 100 operations with operationId, entityId, kind, baseRevision and payload. Only transaction.create, transaction.update and transaction.delete are recognized. Accepted creates return a server entityId. Inspect accepted, rejected and conflict individually. Current update changes only merchant and amount, delete lacks a matching revision guard and create can default missing money to 100 minor units. Remove defaults. Reuse ordinary domain validation, ownership and closed-cycle checks. Replace read-last-plus-one sequencing with atomic per-workspace allocation. Commit mutation, revision, change and unique receipt together. Reject reused IDs with different payloads. Extend commands to accounts, budgets, goals and other mutable synced entities. Publish a tested operation matrix and preserve older web clients. Never acknowledge unsupported fields.

**B3 · Attachments.** The default global JSON body limit around 100 KB can reject base64 before the handler's 2 MB decoded limit. Give only this authenticated route an appropriate bounded parser before the global limit or define a streaming contract. Check decoded bytes, content type and owner. Test below, at and above both limits. Ledger save and receipt retry must remain distinct.

**B4 · Recovery.** [Backup routes](../../backend/src/routes/v1/backups.ts) currently export a limited encrypted v1 account/transaction set. Restore reports applied from confirm without persisting records. Selective-delete removes all ledger transactions in the workspace. Never bind this to clear drafts. Define portable versioned scope, dry run, explicit selection, transactional apply, idempotent retry, sync effects and independent post-restore reads. Separate local cleanup from cloud erasure.

**B5 · Assistant.** POST /assistant/query accepts workspaceId, question (1–300 characters) and optional useGemini. The server summarizes at most 100 recent entries. Do not market this as full-history analysis. Explain that a submitted question goes to SpendLog. Keep Google input limited to predefined explanation topics, excluding raw questions, amounts, merchants, documents and identifiers. Verify the outbound payload with a fake provider. Default to local results when offline, disabled, denied, rate-limited or unavailable.

Close each gate with a route/schema diff, isolated integration tests and evidence from a second read or client. A green HTTP response alone is insufficient.
