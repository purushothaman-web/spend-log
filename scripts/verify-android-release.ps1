# Run from PowerShell after building and copying a signed APK to android/release.
[CmdletBinding()]
param(
    [string]$Sdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { $env:ANDROID_SDK_ROOT }),
    [string]$BuildTools = '35.0.0'
)
$ErrorActionPreference = 'Stop'
if (-not $Sdk) { throw 'Provide -Sdk or set ANDROID_HOME.' }
$root = Split-Path -Parent $PSScriptRoot
$gradle = Get-Content -LiteralPath (Join-Path $root 'android/app/build.gradle.kts') -Raw
if ($gradle -notmatch '(?m)^\s*versionName\s*=\s*"(\d+\.\d+\.\d+)"') { throw 'Expected a stable semantic version' }
$version = $Matches[1]
if ($gradle -notmatch '(?m)^\s*versionCode\s*=\s*(\d+)') { throw 'Missing versionCode' }
$code = $Matches[1]
$name = "SpendLog-v$version.apk"
$apk = Join-Path $root "android/release/$name"
$built = Join-Path $root 'android/app/build/outputs/apk/release/app-release.apk'
$tools = Join-Path $Sdk "build-tools/$BuildTools"
$expectedSigner = '87d7ce398b277ccc3915e5a7073a554766f06ff81147b080bef2318c73a9d103'
$digest = (Get-FileHash -Algorithm SHA256 -LiteralPath $apk).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath "$apk.sha256" -Raw).Trim() -cne "$digest  $name") { throw 'Checksum or filename mismatch' }
if ((Get-FileHash -Algorithm SHA256 -LiteralPath $built).Hash -ne $digest) { throw 'APK differs from local Gradle output' }
$signatures = & (Join-Path $tools 'apksigner.bat') verify --verbose --print-certs $apk
if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed' }
$certs = @($signatures | Where-Object { $_ -match '^Signer #\d+ certificate SHA-256 digest:' })
if ($certs.Count -ne 1 -or $certs[0] -ne "Signer #1 certificate SHA-256 digest: $expectedSigner") { throw 'Unexpected signing certificate' }
$info = & (Join-Path $tools 'aapt.exe') dump badging $apk
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect APK' }
if ($info -match '^application-debuggable' -or $info -notcontains "sdkVersion:'29'" -or $info -notcontains "targetSdkVersion:'35'") {
    throw 'Review release flags or SDK changes'
}
$prefix = "package: name='com.purushothaman.spendlog' versionCode='$code' versionName='$version'"
if (-not $info[0].StartsWith($prefix)) { throw 'Package or version mismatch' }
Write-Output "Verified $name (code $code)"
Write-Output "SHA-256 $digest"
Write-Output "Signer SHA-256 $expectedSigner"
