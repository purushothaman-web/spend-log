# SpendLog for Android

**Android 1.0.0 · local release candidate** · [Setup and testing](SETUP.md) · [Install, sign and update](RELEASE.md) · [Implementation status](IMPLEMENTATION-STATUS.md)

The [native client](../../android/) and [web app](https://spendlog-web.vercel.app/) share the same SpendLog account. Release builds require sign-in on first launch. Use the [release checklist](RELEASE.md) to check which version is available.

## Architecture & Security Highlights

- **Authentication-first startup**: Fresh installs always start at `WelcomeScreen` (Sign In / Register / 2FA / Google Sign-In via Credential Manager). Anonymous local-only and demo modes are strictly gated behind `BuildConfig.DEBUG`.
- **Bounded offline policy**: Returning authenticated users may access their encrypted local workspace offline for up to 14 days after last server verification (`AuthState.OfflineAuthorized`); confirmed `401`/`403` revocations transition to `SessionExpired` while preserving unsynced outbox operations.
- **Device security**: SQLCipher AES-256 encrypted Room database (`MIGRATION_1_2`–`MIGRATION_3_4`) with Keystore-wrapped passphrase, `BiometricPrompt` (`BIOMETRIC_STRONG or DEVICE_CREDENTIAL`), lifecycle auto-lock, `FLAG_SECURE`, recents hiding, and `data_extraction_rules.xml` (`allowBackup="false"`).
- **Synchronization & reconciliation**: Workspace-isolated `SyncWorker` triggered on login, cloud mutations, and foreground resume; account reconciliation emits signed `kind = "adjustment"` operations atomically via `PendingOutboxEntity`.
- **Encrypted portable backups**: PBKDF2-SHA256 + AES-256-GCM encrypted `.spendlog.json` backups via Android SAF with full-payload SHA-256, schema/reference validation, `@Transaction` restore, and independent post-restore Room verification.
- **Smart entry, receipts & OS integrations**: Multi-item + English/Tamil/Tanglish exact-minor-unit parser, native voice (`RecognizerIntent`), camera/gallery receipt compression + on-device ML Kit OCR, GPay/PhonePe notification listener, Glance widget, Launcher shortcuts, Quick Settings tile, and `ACTION_SEND` share sheet.

## Data and recovery

Check Sync Center for pending entries before changing phones. Never clear app storage to fix a sync error. The local backup merge preserves existing records and rejects conflicting values. A copy into another workspace gets separate IDs. Backups cover accounts, active transactions, budgets, goals, bills, merchant rules and loans. They exclude receipt images, credentials and pending synchronization commands. Keep the passphrase separate from the encrypted file. Test recovery in a disposable workspace.

Android statement import accepts CSV. Convert unsupported PDF or spreadsheet exports first. Notification capture depends on the payment app and message format. Review amounts and duplicates before saving.

## Design references

1. Open the [interactive Android prototype](reference/SpendLog-Android.html) directly in a browser for the visual reference. [Home screenshot](reference/Home.png).
2. Read the [product rules](PRODUCT-REQUIREMENTS.md) and [screen register](UI-AND-INTERACTIONS.md) together.
3. Read the [native architecture](ARCHITECTURE-PLAN.md), [API contracts and gaps](API-CONTRACTS.md), and [90-handler index](API-ROUTES.md).
4. Review [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md) and [acceptance tests](ACCEPTANCE.md).

## Design decision

Use five equal positions on phones. Home and Activity sit to the left of **+**, Plan and More to the right. Add opens a sheet over the current destination. Accounts remains one tap from the balance and first in More. Keep native work in the SpendLog monorepo with no paid service dependency or Play Store requirement.
