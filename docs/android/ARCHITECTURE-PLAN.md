# Native implementation architecture

Design reference for the implemented Kotlin and Compose client. Package `com.purushothaman.spendlog` targets Android 10 and later. See [setup](SETUP.md) for the actual project structure.

## Ownership and data flow

Create an independent Gradle build in `android/` with a pinned wrapper, version catalog and reproducible toolchain. Keep Vercel and web builds independent. Suggested modules and boundaries follow.

| Module | Responsibility |
|---|---|
| app | Single activity, Hilt bindings, navigation, permission launchers, startup, release and app links |
| core/model and finance | Immutable types, checked amounts, dates, pure projections and fixture tests without Android dependencies |
| core/database | Encrypted Room, DAO flows, schemas, migrations, transactions, staging and owner isolation |
| core/network | Retrofit/OkHttp, typed DTOs, serialization, authenticated transport, cookie rotation and error mapping |
| core/sync | Repositories, command journal, reconciliation, WorkManager and retry policy |
| core/designsystem | Tokens, typography, motion, icons, sheets, charts, money semantics and previews |
| feature packages | Identity, home, ledger, planning, capture, insights, settings. Split modules only where build isolation helps. |

Compose observes lifecycle-aware StateFlow from ViewModels. Send typed actions to use cases. Use structured coroutines, Flow and injected clock, zone, identifier and dispatcher providers. Room drives the UI as described by the [offline-first guide](https://developer.android.com/topic/architecture/data-layer/offline-first). Never calculate totals in a composable or call network on recomposition. Use DataStore for non-sensitive preferences. Keep tokens and draft text out of navigation arguments and saved-state bundles.

## Storage and consistency

Partition encrypted storage by principal, including separate local and demo identities. Require workspace scope in every query, unique key, event and worker. Keep local UUIDs separate from server IDs. Model references through stable local IDs and a unique owner/workspace/entity/server mapping. Store currency, revision, deletion marker and sync state alongside domain fields.

- Ledger tables include workspaces, accounts, transactions, transfer links, split shares, settlements, contacts, revisions, receipts, categories and merchant rules.
- Planning includes budgets, allocations, goals and contributions, challenges, schedules and occurrences, cycle statements, cards, loans, valuations, scenarios and snapshots.
- Operational records include source drafts, fingerprints, import batches and row outcomes, migration checkpoints, authoritative bases, outbox, cursors and conflicts. Keep projections rebuildable. Index date+ID, account, occurrence, pending work and provider reference within scope.
- Persist a local edit, dependent effects, immutable base and pending operation in one transaction. Local mode omits the network operation. Journal operation ID, kind, local ID, base revision, payload version, dependencies, state, attempt, retry time and redacted error. Freeze sent payloads. Compensate an already sent operation with a new command.
- Export Room schemas, test upgrades from every shipped version, migrate encrypted files and verify counts and totals. No destructive fallback on migration, low disk or unavailable keys. Explain recovery before any reset.

## Sync state machine

1. Bind work to a validated identity and workspace generation. Stage bootstrap at its watermark. Validate ownership, references and completeness before swapping the base. Reapply outstanding edits. Never replace the only local copy with a partial response.
2. On launch, reconnect, manual retry or background schedule, enqueue unique connected work per partition. Serialize with foreground sync. Pull ordered remote changes, reconcile and push ready operations in causal order. Wait for a create mapping before sending dependent edits. Pull again to convergence.
3. On acceptance store the canonical ID, revision and normalized base, remap dependencies and retire only that operation atomically. Ignore repeated receipts and old revisions. Apply each pull page and cursor together. Preserve tombstones until safe compaction. Recover stale sending leases after process death.
4. Retry timeouts and transient failures with bounded exponential backoff and jitter using the identical operation ID. Respect Retry-After. Validation and closed cycles require correction. Pause revoked sessions. Quarantine malformed replies and missing mappings. Expose per-item reason and next action.
5. Compare base, local and server. Merge only independent nonfinancial edits with proven invariant safety. For conflicting money, account, date, linked movement or deletion show totals before and after each choice. Keep server or resubmit confirmed local correction against latest revision with a fresh ID. Recheck if it changes again. Preserve evidence until resolved.
6. Rebootstrap on invalid/expired cursor with outbox intact. Stop old workers on logout or identity changes, invalidate late responses, clear notifications and widget caches and lock the old partition. Reauthenticate the same owner to resume. See [server prerequisites](API-CONTRACTS.md).

## Privacy and native integrations

- Use Android Keystore to wrap per-owner encryption keys for Room, private files and session storage. Exclude secrets and financial data from automatic OS backups. Lock sensitive routes on timeout or manual action using BiometricPrompt with device credential fallback. While keys are inaccessible defer network work and avoid persisting notification text. Hide recents, support secure screenshot blocking, clear sensitive clipboard use and redact logs, exceptions and analytics. Encryption is mandatory even if the prototype shows a switch.
- Payment capture is disabled until the user selects apps and grants [notification listener access](https://developer.android.com/reference/android/service/notification/NotificationListenerService). Recheck access and actual package identity before processing. Prioritize Google Pay and PhonePe. Add validated adapters for Paytm, BHIM, CRED, Amazon Pay and selected banks. Ignore unknown sources, groups, promotional messages, OTPs, pending, failed and cancelled payments. No SMS, accessibility scraping or bank credentials.
- Extract only needed facts in memory, discard raw text, normalize direction, amount, merchant, timestamp, masked account hint and reference. Dedupe notification updates by source key and exact provider reference. Score nearby amount, time, account and alias matches against manual and imported entries. Show uncertain pairs for review. Preserve legitimate repeated fares. Provide review and dismiss notification actions with immutable scoped intents. No automatic posting.
- Text and speech produce candidate rows with language, amount, date, category and ambiguity markers. Prefer on-device recognition. Ask for microphone only on voice use. Camera or system picker feeds local OCR for merchant, date, total, tax and line items. Check totals, allow crop, correct and retake. Strip metadata, compress and encrypt receipts. Cloud attachment upload requires consent and a confirmed parent ID. Remove temporary files on cancellation.
- Accept shared text, images and supported statement files through validated content URIs. Bound size, type and parser resources. Treat external content as untrusted. Launcher quick expense, Quick Settings voice tile, share target, notifications and Glance widget all pass through the lock gate. Widgets default masked, refresh on relevant changes, remove stale content on sign-out and disclose last refresh.
- Schedule local reminders for bills, EMIs, subscriptions, thresholds, settlements, goals, pending drafts, evening spending review and tomorrow's allowance. Request notification posting separately. Respect quiet hours, snooze and disabled channels. Recompute after reboot, clock or zone changes. Use stable per-event identifiers to avoid duplicate alerts. No guarantee of exact background timing.
- Use the system document picker for explicit exports. Portable backups need versioned authenticated encryption using a maintained library, independent recovery passphrase, integrity checks, manifest and schema migration. Never depend solely on one device's Keystore for portability. Save weekly to a user-approved destination with a separate recoverable protection method. Report lost access. Decrypt into staging, validate ownership and references, preview counts and collisions, confirm, apply atomically and read back. Exclude credentials, raw notifications and device keys. Keep existing data recoverable after failure.
