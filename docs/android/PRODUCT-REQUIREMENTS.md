# Android Product Requirements — PLANNED / NOT STARTED

> **Status**: **PLANNED / NOT STARTED**.

## Approved Platform & Product Decisions

| Decision | Requirement |
| :--- | :--- |
| Stack | Native Kotlin, Jetpack Compose, Material 3, Room database |
| Branding | SpendLog, 04A Ribbon Emerald, local `Manrope` fonts (`manrope_regular`, `manrope_medium`, `manrope_semibold`, `manrope_bold`), light theme only |
| Connectivity | Offline-first local Room cache + durable outbox synced against `/api/v1/sync/*` |
| Financial Parity | Exact minor-unit `Long`/`BigInt` arithmetic matching [../fixtures/finance.json](../fixtures/finance.json) |
| Currency & Locale | Default INR with Indian grouping, `Asia/Kolkata` timezone suggestion, English UI, English/Tamil/Tanglish smart entry |
| Security | Biometric/device lock (`BiometricPrompt`), owner-partitioned Room storage, no SMS scraping or bank credentials |
| Distribution | Personal signed APK distributed via GitHub Releases (no Play Store submission or paid update service) |
| Backend Compatibility | Reuses existing Express `/api/v1/*` API, JWT access + refresh session auth, and `/api/v1/sync/bootstrap`, `/push`, `/pull` |
