# SpendLog Android — Implementation Status Tracker

> Earlier rows are historical milestones. The current release checklist is in [RELEASE.md](RELEASE.md).

## Phase 15F.2 — personal-use corrections

Local implementation only. Production synchronization needs the updated backend before a negative adjustment can be accepted. This work does not authorize release signing, deployment or publication.

| Area | Behavior to verify |
|---|---|
| Reconciliation | The sync API permits negative adjustments and rejects zero or negative ordinary expenses. Confirm a new account reaches the server before dependent entries and one adjustment appears after retry. |
| Session expiry | A confirmed authentication rejection clears the saved offline authorization. Restart offline and verify the login gate. Reauthenticate the same owner to access queued records. |
| Backup | The restore targets an existing workspace. Copies to other workspaces remap ledger IDs and links. Conflicting existing values stop the transaction. Verify all seven entity groups and the imported liquid total. Restore is a local merge, not a cloud replacement. |
| Receipts | New attachments are encrypted on device. Activity opens View receipt when amounts are visible. Existing JPEGs migrate when opened. Portable backups exclude images. |
| Smart entry | Selected entries and their outbox commands commit together locally. Exercise an invalid second item and confirm nothing was added. |
| Capture cleanup | Only pending review items for the selected owner and workspace should disappear. |
| External actions | Try a shortcut, tile, payment text and image share while signed out and while locked. Confirm the intended action opens once after authentication and no entry posts automatically. |

Earlier device evidence applies to earlier builds. Repeat the affected journeys using an isolated account before approving a personal release.

## Phase Tracker

| Phase | Name | Status | Notes |
| :--- | :--- | :--- | :--- |
| 01–05 | Planning, Design, Prototype & Docs | `VERIFIED` | Finalized in `docs/android/` |
| 06 | Development Environment & Device | `IMPLEMENTED` | JDK 21 + Android SDK 35 (`D:\Android\Sdk`) + ADB ready; physical phone deferred until after coding |
| 07A | Backend Audit & Regression Baseline | `VERIFIED` | Audited B1–B5; `10/10` finance, `7/7` backend, `94/95` acceptance (`[GATE6]` expects legacy `verify.js --docs`) |
| 07B | Sync Integrity & Entity Coverage | `VERIFIED` | Atomic `syncSeq`, full bootstrap/pull/push (`transaction`, `account`, `budget`, `goal`), web-writer emission, `sync-v1.test.ts` |
| 07C | Attachments, Backups & AI Contract | `VERIFIED` | Scoped `4mb` attachments parser (B3), transactional/idempotent restore & scoped selective-delete (B4), assistant `sampleSize`/`totalEntries` (B5) |
| 08 | Native Android Shell & Design System | `IMPLEMENTED` | Gradle 8.10.2 wrapper, AGP 8.7.3, Kotlin 2.0.21, Hilt, 04A/Manrope light theme, Splash, 5-slot bar + rail, 34 route shells; `assembleDebug`, `lintDebug`, `testDebugUnitTest` pass |
| 09A–09C | Persistence, Auth & Offline Sync | `IMPLEMENTED` | **09A–09C VERIFIED (JVM)**: Encrypted Room, Auth/2FA/Cookies, `SyncRepository`, `SyncWorker`, `Welcome/Profile/Setup/SyncCenter` screens, `AuthAndSyncTest` pass |
| 10A–10C | Core Financial Workflows | `IMPLEMENTED` | **10A–10C VERIFIED (JVM)**: `FinanceEngine`, `LedgerRepository`, `PlanningRepository`, Home/Activity/Accounts/History/QuickAdd, Plan/Budgets/Goals/Bills/Challenges/Salary/Cycle/Calendar, Forecast/People/Loans/Worth, `FinanceParityTest`, `LedgerFlowTest` & `PlanningAndForecastFlowTest` pass |
| 11A–11C | Capture, Automation & Portability | `IMPLEMENTED` | **11A–11C VERIFIED (JVM)**: GPay/PhonePe `NotificationListenerService`, `PaymentNotificationParser`, `CaptureRepository`, `EveningReviewWorker`, `SpendLogGlanceWidget`, `PortabilityRepository` (CSV + rollback + JSON backup/restore), 7 screens & `CaptureAndPortabilityTest` pass |
| 12 | Financial Intelligence & Gemini | `IMPLEMENTED` | **12 VERIFIED (JVM)**: `IntelligenceRepository`, `InsightsScreen`, `HealthScreen`, `ReplayScreen`, `AssistantScreen` (`/api/v1/assistant/query` + local deterministic fallback), `IntelligenceAndAssistantTest` pass |
| 13 | Hardening & Physical Device QA | `VERIFIED` | **Verified on `motorola edge 60 fusion` (Android 17, SDK 37, `ZN5224VMCV`)**: `assembleDebug`, `lintDebug` (0 errors), `testDebugUnitTest` (16/16), & `connectedDebugAndroidTest` (1/1 live E2E Quick Add + navigation) pass |
| 14 | Signed APK & GitHub Releases | `IMPLEMENTED` | **14 VERIFIED**: `UpdateRepository`, `UpdatesScreen` (GitHub Releases + SHA-256), `signingConfigs.release`, Login-first `WelcomeScreen` onboarding gate, `ReleaseAndUpdaterTest`, `lintVitalRelease`, `minifyReleaseWithR8` & `assembleRelease` pass |
| 15A | Build Stability & Project Health | `VERIFIED` | **15A VERIFIED**: `SpendLogApp` implements `Configuration.Provider` (`HiltWorkerFactory` + `WorkManagerInitializer` disabled in Manifest); `ksp.incremental=false` + `-Xmx3072m`; `clean assembleDebug`, `assembleDebug testDebugUnitTest lintDebug`, backend `typecheck`/`test:unit` (`10/10` + `9/9`) & `verify:docs` pass |
| 15B | Authentication & Device Security | `IMPLEMENTED` | **15B VERIFIED (JVM)**: Centralized `AuthState` machine, separate auth/app nav graphs (no Home before auth, no auto local workspace), debug-only local/demo gates, `BiometricHelper` (`BiometricPrompt`), `FragmentActivity` lifecycle lock, `FLAG_SECURE` + recents hiding, Credential Manager Google Sign-In, `AuthAndSyncTest` (3/3), `assembleDebug` & `lintDebug` pass |
| 15C | Data Integrity, Sync & Recovery | `IMPLEMENTED` | **15C VERIFIED (JVM)**: Auto `SyncWorker` scheduling (login/mutations/foreground) with principal+workspace isolation tags, >100-op outbox batch loop, AES-256-GCM + PBKDF2 passphrase-encrypted backups via SAF (`CreateDocument`/`OpenDocument`), post-restore Room verification, scoped draft cleanup, `CaptureAndPortabilityTest` (3/3), `AuthAndSyncTest` (3/3), `assembleDebug` & `lintDebug` pass |
| 15D | Complete Missing Functional Features | `IMPLEMENTED` | **15D VERIFIED (JVM)**: Tanglish + multi-item `parseSmartEntries`, Voice `RecognizerIntent` + Receipt picker in Quick Add, Launcher Shortcuts (`shortcuts.xml`), Quick Settings `SpendLogTileService`, `ACTION_SEND` share intent, SAF CSV import & formula-safe CSV export, inline Transaction Edit (`ActivityScreen`), Account Reconciliation (`AccountsScreen`), 18/18 unit tests, `assembleDebug` & `lintDebug` pass |
| 15E | Complete UI & Prototype Parity | `IMPLEMENTED` | **15E VERIFIED (Static/Lint)**: Standardized `SpendLogColors.Canvas`, `17.dp` horizontal grid, `SpendLogRibbonLogo` headers & `ScreenHeader` across all 34 routes (`PlanScreen`, `ForecastAndDebtScreens`, `IntelligenceScreens`, `CaptureAndAutomationScreens`, `PortabilityScreens`, `UpdatesScreen`); `assembleDebug` & `lintDebug` pass |
| 15F | Practical Complete Testing | `VERIFIED` | **15F VERIFIED**: **19/19 JVM/Migration unit tests** pass across all 10 suites + **`connectedDebugAndroidTest` (1/1) PASSED** on `motorola edge 60 fusion` (Android 17, SDK 37) |
| 15F.1 | Corrective Implementation & Verification | `IMPLEMENTED` | **15F.1 VERIFIED (JVM/Lint/Docs)**: Fixed `deleteAccount` auth reset + HTTP 401/403 vs `IOException`, `reconcileAccount` atomic outbox + sync, `@Transaction` validated backup restore + verification, receipt compression + ML Kit OCR + camera, multi-entry Tanglish/Tamil exact `BigDecimal` parser, external intent routing (`TileService`/`shortcuts.xml`/`ACTION_SEND`), split instrumentation tests, lint cleanup (`0` errors, `85` warnings), `README.md` + `verify-docs.mjs`. **20/20 Android unit/migration tests** + `10/10` finance + `9/9` backend + `verify:docs` pass. Physical device re-verification of new 15F.1 flows pending |
| 15G.1–7 | Release candidate | IMPLEMENTED | Owner reports completion. Local signed v1.0.0 matches the checksum file. Physical testing was not repeated during repository preparation. |
| 15G.8–10 | CI, documentation and commit planning | PREPARED | Local preparation only. Hosted checks require a push. |
| 15G.11–12 | Publication and installation | PENDING | Confirm release commit, attest tested artifact and approve publication. |

## Acceptance Suite Tracker (`T01`–`T16`)

| ID | Target Phase | Status | Evidence |
| :--- | :--- | :--- | :--- |
| T01 | 08, 13 | `VERIFIED` | 34 screen IDs, 5-slot bar contract & brand tokens pass JVM unit tests (`Phase08ShellContractTest`) and live UI boot/navigation on `motorola edge 60 fusion` (`connectedDebugAndroidTest`) |
| T02 | 09B, 13 | `IMPLEMENTED` | Login/2FA/sessions/delete & `requiresTwoFactor` verified in `AuthAndSyncTest` (MockWebServer) |
| T03 | 07B, 09B, 09C | `IMPLEMENTED` | Single-flight `401` refresh verified in `AuthAndSyncTest` (MockWebServer) |
| T04 | 07B, 09C, 10A | `IMPLEMENTED` | Server-side sync bootstrap/push/pull/tombstones/410 verified in `sync-v1.test.ts` |
| T05 | 07B, 09C | `IMPLEMENTED` | Server-side revision conflict & stale delete rejection verified in `sync-v1.test.ts` |
| T06 | 10A | `IMPLEMENTED` | All 11 shared financial vectors (`docs/fixtures/finance.json`) & Indian grouping verified in `FinanceParityTest` |
| T07 | 10A | `IMPLEMENTED` | Live ledger add (₹28,200 -> ₹180 -> ₹28,020), soft delete + Undo, transfer, reconciliation & cloud outbox verified in `LedgerFlowTest` |
| T08 | 10C | `IMPLEMENTED` | Cash-flow forecast, what-if simulator, splits, loans & net worth verified in `PlanningAndForecastFlowTest` |
| T09 | 10B, 10C | `IMPLEMENTED` | Monthly budgets, protected-reserve goals impacting daily allowance & recurring end-of-month clamping verified in `PlanningAndForecastFlowTest` |
| T10 | 11A | `IMPLEMENTED` | GPay/PhonePe notification parsing, 5-min deduplication, merchant rules & evening review verified in `CaptureAndPortabilityTest` |
| T11 | 11B | `IMPLEMENTED` | Voice-to-entry & UPI QR URI parsers verified in `CaptureAndPortabilityTest`; Glance widget & WorkManager reminder wired (physical launcher QA in Phase 13) |
| T12 | 07C, 11C | `IMPLEMENTED` | Server-side import/commit/rollback + Android CSV preview/import/1-tap rollback verified in `CaptureAndPortabilityTest` |
| T13 | 07C, 11C | `IMPLEMENTED` | Server-side backup export/restore + Android JSON backup export/restore/selective-delete verified in `CaptureAndPortabilityTest` |
| T14 | 07C, 12 | `IMPLEMENTED` | Server-side assistant sample metadata & Android `IntelligenceAndAssistantTest` (health score, insights, replay, local fallback & MockWebServer `sampleSize`/`totalEntries` + Gemini opt-in) pass |
| T15 | 09A, 11B | `IMPLEMENTED` | `SpendLogGlanceWidget` respects `UserPreferences.maskAmounts` (`₹••••`) & `EveningReviewWorker` gates on pending count + `POST_NOTIFICATIONS` |
| T16 | 14 | `IMPLEMENTED` | Semver comparison, GitHub Releases APK asset & SHA-256 extraction verified in `ReleaseAndUpdaterTest`; `assembleRelease` + R8 minification pass (unsigned until local keystore is supplied) |
