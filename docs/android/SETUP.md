# Android development and testing

Open [android](../../android/) in Android Studio. The single app module uses Kotlin, Compose, Hilt, Room, SQLCipher, WorkManager and Retrofit. Gradle versions are in the [catalog](../../android/gradle/libs.versions.toml). Keep JDK 21, Android SDK platform 35, Build Tools 34 and 35, and platform-tools available. Configure ANDROID_HOME or an untracked local.properties. Use the checked-in Gradle wrapper.

## Local checks

In PowerShell from the repository root run

```powershell
Set-Location android
.\gradlew.bat assembleDebug testDebugUnitTest lintDebug
```

For a fresh test execution use `.\gradlew.bat :app:testDebugUnitTest --rerun`. Read the XML in `app/build/test-results/testDebugUnitTest` and the lint report in `app/build/reports/lint-results-debug.html`. If generated Kotlin files disappear, stop concurrent builds of the same directory before retrying. Do not clear the device database.

The [Android workflow](../../.github/workflows/android.yml) runs debug and JVM checks on matching pull requests, main pushes and manual dispatch. It checks the wrapper, uses JDK 21 and needs no signing secrets. The [repository workflow](../../.github/workflows/ci.yml) covers finance, backend, web and documentation. A green hosted build does not establish device behavior or release signing.

## Test safely

The debug package ends in `.debug`. It can coexist with the signed app, with separate storage. Check the API endpoint before signing in, as debug can reach the production origin. Use the debug-only local flow or a disposable test account. Avoid personal data in reports and screenshots.

Run `.\gradlew.bat connectedDebugAndroidTest` only with a dedicated test profile or emulator. The instrumentation suite creates records and expects a signed-out starting state. Use the [acceptance checklist](ACCEPTANCE.md) for physical checks. Record the version, signing identity, OS, scenario and observed outcome.

## Source map

- [Entry activity](../../android/app/src/main/java/com/purushothaman/spendlog/MainActivity.kt) handles startup, lifecycle privacy and external requests.
- [Data repositories](../../android/app/src/main/java/com/purushothaman/spendlog/data) manage authentication, ledger writes, planning, capture, backups and synchronization.
- [Core](../../android/app/src/main/java/com/purushothaman/spendlog/core) contains the database, transport, financial calculations and security helpers. Keep the [Room schemas](../../android/app/schemas) versioned and test migrations before upgrades.
- [Compose UI](../../android/app/src/main/java/com/purushothaman/spendlog/ui) implements navigation, sheets, widgets and screens.

## Troubleshooting

- Google sign-in works only in debug — check the Android OAuth package and release certificate fingerprint, then verify the web client ID used as server audience. Keep private credentials out of the APK.
- A negative reconciliation stays pending — confirm the deployed API accepts signed adjustment amounts and check Sync Center before retrying. Do not recreate the same adjustment.
- An attachment is missing after migration — receipt images remain on the original device. Existing JPEG attachments are encrypted when read.
- A session expired — sign in again as the same owner to recover local pending edits. A confirmed revocation invalidates offline authorization.
