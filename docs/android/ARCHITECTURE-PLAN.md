# Android Architecture Plan — PLANNED / NOT STARTED

> **Status**: **PLANNED / NOT STARTED**.

## Native Boundaries

Use Kotlin, Jetpack Compose, Material 3, and ViewModels exposing immutable `StateFlow`. Suggested stack: Coroutines and Flow, Hilt, Room, DataStore for non-sensitive settings, Retrofit/OkHttp, and WorkManager. Pin compatible versions with a Gradle version catalog and wrapper. Keep client secrets and signing keys out of source control.

Suggested package structure inside future `android/`: `app`, `core/model`, `core/database`, `core/network`, `core/designsystem`, `core/sync`, and feature packages by destination. Keep financial commands outside composables and verify parity with [../fixtures/finance.json](../fixtures/finance.json).

Follow [Android offline-first guidance](https://developer.android.com/topic/architecture/data-layer/offline-first). Room holds an owner-partitioned cache and durable outbox; the server decides accepted revisions.

## Synchronization Contract

| State | Required Behavior |
| :--- | :--- |
| Bootstrap | Fetch authorized snapshot + cursor from `GET /api/v1/sync/bootstrap`. Stage under owner partition and promote atomically. |
| Local write | Save entity change, previous authoritative base, and pending outbox command in one DB transaction with a stable `operationId`. |
| Pending → sending | Enqueue unique network-constrained WorkManager job per workspace; preserve causal order (`create → edit → delete`). |
| Acknowledged | Apply returned revision and remove only the matching outbox entry; replayed acknowledgements must not duplicate money. |
| Rejected | Surface validation, closed-cycle, or revoked-membership reason; do not loop retry. |
| Transport failure | Bounded backoff; retry the exact same `operationId` on unknown outcome. |
| Conflict | Display base, local, and server values with total impact; never silently overwrite money by timestamp. |
| Pull | Apply ordered upserts and tombstones from `GET /api/v1/sync/pull` with next cursor; re-bootstrap on expired cursor without losing queued commands. |
| Identity change | Stop work, revoke credentials, and lock old partitions before rendering a new user. |

## Native Permissions & Device Integrations

- **App lock**: `BiometricPrompt` + device credential fallback; local unlock never mints a new server session.
- **Payment notification detection**: Explicit opt-in `NotificationListenerService` with package allowlist, local parsing only, rejecting OTPs and failed payments. No SMS permission or accessibility scraping.
- **Voice & camera**: Just-in-time permission requests, on-device recognition/OCR preferred, manual fallback always available.
- **Widgets**: Jetpack Glance for Quick Add, allowance, and upcoming bills, masked by default.

## Personal APK Distribution

Generate a signed release APK with a stable package ID, SHA-256 checksum, and release notes, published to GitHub Releases only upon explicit user approval.
