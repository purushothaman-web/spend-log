# SpendLog Android releases

## Install or upgrade

Use [GitHub Releases](https://github.com/purushothaman-web/spend-log/releases) once the first stable release is published. Android 10 or later is required. The app checks GitHub and opens the selected asset externally. The user performs the download and checksum check. There is no silent installation.

1. Let pending changes synchronize and make an encrypted backup. Preserve the original device because receipt photos are local. Keep the backup passphrase separately.
2. Download the APK and its matching `.sha256` file from the same stable release. Compare `Get-FileHash -Algorithm SHA256 .\SpendLog-v1.0.0.apk` against the published hash. Substitute the actual asset name for later releases.
3. Check the signer against the trusted fingerprint below with `apksigner verify --print-certs` when available. Stop on an unexpected signature or checksum. The checksum alone cannot authenticate a publisher.
4. Open the APK and confirm Android's installation prompt. If Android requires permission for this source, revoke it afterward. For an upgrade, keep the same app ID and signer and increase versionCode. If installation fails, check those values before doing anything else. Never uninstall to bypass an upgrade failure.
5. Sign in using the existing SpendLog account and confirm the intended workspace, balances and pending changes. Enable device authentication in Security. Notification access is optional and separate from reminders.

## Candidate v1.0.0

| Field | Verified local value |
|---|---|
| Package | `com.purushothaman.spendlog` |
| Version | 1.0.0, code 1 |
| SDK | Minimum 29, target 35 |
| APK | `SpendLog-v1.0.0.apk`, 70,904,380 bytes |
| APK SHA-256 | `81a2b96c1620c71d1b8c6c3d1f008c07f3fa7cc4e317e72b81246f80a6d27984` |
| Signing certificate SHA-256 | `87d7ce398b277ccc3915e5a7073a554766f06ff81147b080bef2318c73a9d103` |

The local checksum is for these exact bytes. Recheck after every rebuild. A signature and matching checksum alone do not establish the source commit.

## Maintainer checklist

1. Review the Git diff and choose a clean approved commit. Check the hosted Android and repository workflows and the deployed API revision. Web deployments and Android releases are separate operations.
2. Keep the original keystore and two recoverable encrypted copies outside Git. Store credentials separately. Use [the example](../../android/keystore.properties.example) to configure the ignored `android/keystore.properties` locally. Use an absolute path with forward slashes. Never upload the key or the properties file. Confirm that Google recognizes the release certificate and package.
3. Increment versionName and versionCode in [app configuration](../../android/app/build.gradle.kts) for each new version. From `android` run `.\gradlew.bat assembleRelease lintRelease testReleaseUnitTest`. Never distribute unsigned audit output. Check the release manifest, R8 behavior, camera, OCR, offline restart, signed reconciliation and upgrade on the target device.
4. Copy the signed output to `android/release/SpendLog-v<version>.apk`. Write a checksum file containing the lowercase hex digest, two spaces and the filename, then a newline. Keep both out of Git. From the root run `.\scripts\verify-android-release.ps1`. Pass `-Sdk D:\Android\Sdk` if needed. This reads both local copies, validates the digest, signer, package, version and SDK policy, and rejects debuggable APKs.
5. Record the exact source SHA and the tested APK digest. If the source or binary differs, rebuild and repeat affected checks. Obtain explicit approval before tagging or publishing. Upload only the APK and checksum. Put the APK hash first in the release body because the updater extracts the first 64-digit hex digest. Never include keystores, private logs or test databases.
6. After publication, download the asset again and compare its digest. Verify the app can discover the stable release. If a regression occurs, stop distribution and prepare a compatible, higher-code fix with the same signer. Avoid database downgrades.

## Draft release notes for v1.0.0

**SpendLog for Android 1.0.0** brings the SpendLog account, ledger and planning tools to Android 10+. Review payment suggestions, capture receipts, log multiple expenses and check pending changes in Sync Center. Camera, voice, payment detection and notifications are optional. Review suggested entries before saving. Portable backups exclude receipt photos. Install from the attached APK after checking its SHA-256.

APK SHA-256 `81a2b96c1620c71d1b8c6c3d1f008c07f3fa7cc4e317e72b81246f80a6d27984`.
