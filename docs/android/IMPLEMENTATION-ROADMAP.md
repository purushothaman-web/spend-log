# SpendLog Android implementation roadmap

Historical implementation sequence. See [current status](IMPLEMENTATION-STATUS.md) for release progress.

## How to work with the implementation agent

Start with a read-only review of the current branch and a proposal for **06 only**. For each phase or lettered subphase identify dependencies, files, contracts, user journeys, risks, commands, device checks and rollback. Wait for approval before implementing that proposal. Keep changes scoped. Do not infer permission to commit, push, deploy, publish, create signing credentials or change live data.

Finish each approved unit with an evidence report and the next proposal. Pause for approval. Carry unverified work forward explicitly and block dependent sign-off. A mock, toast, placeholder or successful build cannot close a behavioral requirement.

| Report field | Evidence to include |
|---|---|
| Scope | Phase, source revision, changed files and requirement or screen IDs |
| Demonstration | Reproduction steps, before/after results, screenshots or short clips using sample data |
| Checks | Exact commands, versions, device/API level, passed, failed and unrun checks |
| Safety | Migration and rollback results, privacy observations and unresolved issues |
| Next decision | Remaining gaps, dependency impact and next phase proposal |

## Design baseline

01 established financial scope, identity modes and personal GitHub APK distribution. 02 defines five navigation positions. 03 fixes the light 04A/Manrope design and motion. 04 supplies the approved hybrid and revised interactive reference. 05 records the API audit and implementation handoff. Browser validation is not evidence of native behavior.

## 06 · Prepare the Windows and device environment

- Recheck the previous inventory. Windows 11, 16 GB RAM, JDK 21, Git, Node and command-line tools were seen. Android Studio, SDK platform, Build Tools, platform-tools/ADB and ANDROID_HOME were outstanding. Do not assume this snapshot is current.
- Select a compatible stable Android Studio, AGP, Kotlin, Compose BOM, Gradle wrapper, JDK, compile and target SDK combination. Record versions and SDK location. Install missing components within approved scope. Use the wrapper, no global Gradle or Kotlin dependency.
- Connect Motorola Edge 60 Fusion, 8 GB, with the data cable. Enable USB debugging and approve the host on device. Check `adb devices -l`, `adb shell getprop ro.build.version.release` and `adb shell getprop ro.build.version.sdk`. Redact serials. Use a physical phone first and a secondary API 29 emulator plus resizable tablet when available.
- **Exit** SDK packages and Java resolve from terminal and IDE, actual phone API recorded, ADB authorized or physical checks marked pending. No APK requirement yet.

## 07 · Make the backend safe for a second client

- **07A** Compare the 90-route snapshot with current source, run existing web/API tests against disposable data and capture sanitized request/response fixtures. Establish B1/B2 matrix for every domain, including web writers and revision rules.
- **07B** Implement shared mutation validation, atomic receipts and sequence allocation, full bootstrap, pull and outbox contracts. Test multi-client writes, retries, retention and invalid IDs. Verify older web consumers.
- **07C** Resolve B3–B5, missing domain operations and privacy controls. Verify imports, attachments, backup read-back and selected deletion. Add contract tests for each extension. Keep unrelated production configuration intact.
- **Exit** T03–T05 and T12–T14 server cases pass in isolation. If approval for server changes is deferred, plan only independent shell/local work and label cloud flows blocked.

## 08 · Build the native shell

Create the Gradle project and CI checks scoped to Android. Build modules, dependency injection, debug configuration and synthetic previews. Add fonts, icon variants, splash, lock boundary, theme, navigation stacks, centered Add, rail, sheets, semantics and motion. Provide sample Home and deep-link routing for every screen ID. Update repository status and its documentation verifier together when real implementation starts.

**Exit** From android run `.\gradlew.bat assembleDebug lintDebug testDebugUnitTest` and install a debug build on an approved target. Demonstrate T01 on a compact phone and wide window. Route shells remain open work until each real flow passes.

## 09 · Identity, persistence and offline operation

- **09A** Room schemas, keys, migration tests, demo reset, local onboarding, preferences, owner partitions, lock and session isolation.
- **09B** Email and Google, links, verification/reset, second factor and recovery, profile, sessions, workspace switching and account deletion against staging.
- **09C** Repositories, bootstrap, outbox, mappings, conflict comparison, sync center, migration preview and retry. Exercise a small real ledger slice through two clients before expanding.
- **Exit** T02–T05 and T15 identity cases pass. Prove no data crosses owners after process death or a late response.

## 10 · Build the financial workflows

- **10A** Port finance fixtures. Implement accounts, reconciliation, Home, Activity, Add, all transaction types, search, pins, repeats, editing, history and undo.
- **10B** Budgets, goals, challenges, income, allocations, bills, calendar and cycle statements. Wire Home reserve and daily allowance breakdown to the same projections.
- **10C** People, settlements, cards, loans, valuations, affordability, forecast comparison, saved scenarios and snapshots. Verify offline → online → web round trips for each mutable entity.
- **Exit** T06–T09 pass. Each Plan destination has populated, empty and error states and reconciles to its source records.

## 11 · Capture, automation and data portability

- **11A** Payment source settings, notification adapters, review inbox, matching, rules and evening review. Start with sanitized Google Pay and PhonePe fixtures. Validate additional sources individually.
- **11B** English/Tamil/Tanglish entry, voice, OCR, attachments, share intents, shortcuts, tile, widgets and local reminders.
- **11C** Statement preview and rollback, CSV export, encrypted portable backup, weekly scheduling, restore verification and scoped deletion.
- **Exit** T10–T13 and T15 device cases pass, including denial paths. Record which adapters have real-device evidence. No invented app compatibility.

## 12 · Explain spending and decisions

Build insights, health, replay, assistant and contextual Ask links. Implement deterministic local evidence and draft actions first. Then add consented server explanations, provider availability, limits and fallback. Verify the same amounts across Home, reports and assistant.

**Exit** T14 passes with network disabled and with a fake provider. Demonstrate cancellation and confirmed draft creation separately.

## 13 · Hardening and release rehearsal

Run the complete suite including Room upgrades, UI instrumentation, offline recovery, contract regression, physical accessibility, privacy, stability, startup and scroll profiling. Repeat on a release-like build. Run `.\gradlew.bat connectedDebugAndroidTest` with an authorized target. Verify web regression and record separate outstanding manual production checks. Resolve blockers and every skipped item before release sign-off.

**Exit** All 34 screen rows and non-screen paths have evidence. No unresolved data loss, leakage, incorrect money, accessibility blockers or unverified mandatory features.

## 14 · Personal GitHub APK

Freeze package identity and version policy, protect and back up the signing key outside Git, and follow [Android signing guidance](https://developer.android.com/studio/publish/app-signing). Use a manually dispatched, approval-gated build with restricted secrets. Build a signed release APK, verify with apksigner, generate SHA-256, record certificate fingerprint and publish notes covering migrations, permissions, compatibility and known issues. Test fresh installation and in-place upgrade before asking for release permission.

Update UI checks the trusted repository for a newer stable versionCode, shows release notes and download status, verifies package, digest and expected signing identity and opens the Android package installer only after consent. Handle unavailable installer permission, cancellation, offline, corrupt download and downgrade. Never silently install. A rollback build must preserve schema compatibility and use an eligible versionCode.

**Exit** T16 passes. Provide the artifact location, integrity evidence and release proposal. Publishing requires separate explicit approval.
