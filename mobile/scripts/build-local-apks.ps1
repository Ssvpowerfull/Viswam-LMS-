#Requires -Version 5.1
<#
  Build App APK + Test APK locally (NO EAS).
  Usage:
    cd "E:\Vishwam LMS\mobile"
    .\scripts\build-local-apks.ps1
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$MobileRoot = Split-Path -Parent $PSScriptRoot
$AndroidRoot = Join-Path $MobileRoot "android"

function Resolve-JavaHome {
  if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
    return $env:JAVA_HOME
  }
  $patterns = @(
    "C:\Program Files\Microsoft\jdk-17*",
    "C:\Program Files\Eclipse Adoptium\jdk-17*",
    "C:\Program Files\Java\jdk-17*"
  )
  foreach ($pattern in $patterns) {
    $hit = Get-ChildItem $pattern -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if ($hit) { return $hit.FullName }
  }
  throw @"
JDK 17 not found. Install it first:
  winget install Microsoft.OpenJDK.17
"@
}

function Resolve-AndroidSdk {
  if ($env:ANDROID_HOME -and (Test-Path $env:ANDROID_HOME)) {
    return $env:ANDROID_HOME
  }
  $candidates = @(
    "$env:LOCALAPPDATA\Android\Sdk",
    "$env:USERPROFILE\AppData\Local\Android\Sdk",
    "C:\Android\Sdk"
  )
  foreach ($path in $candidates) {
    if (Test-Path $path) { return $path }
  }
  throw @"
Android SDK not found.

Install Android Studio from https://developer.android.com/studio
Then in Android Studio: Settings -> Languages & Frameworks -> Android SDK
Note the SDK path (usually C:\Users\YOUR_NAME\AppData\Local\Android\Sdk)

Then run in PowerShell:
  `$env:ANDROID_HOME = "`$env:LOCALAPPDATA\Android\Sdk"
  `$env:Path = "`$env:ANDROID_HOME\platform-tools;" + `$env:Path

Re-run: .\scripts\build-local-apks.ps1
"@
}

Write-Host "=== VISWAM LMS - Local APK build (PowerShell, no EAS) ===" -ForegroundColor Cyan

$env:JAVA_HOME = Resolve-JavaHome
$env:Path = "$env:JAVA_HOME\bin;" + $env:Path
Write-Host "JAVA_HOME: $env:JAVA_HOME"

$sdk = Resolve-AndroidSdk
$env:ANDROID_HOME = $sdk
$env:Path = "$sdk\platform-tools;$sdk\cmdline-tools\latest\bin;" + $env:Path
Write-Host "ANDROID_HOME: $sdk"

if (-not (Test-Path $AndroidRoot)) {
  Write-Host "Running expo prebuild..."
  Push-Location $MobileRoot
  npx expo prebuild --platform android --no-install
  Pop-Location
}

& (Join-Path $MobileRoot "scripts\setup-android-instrumentation.ps1")

$localProps = Join-Path $AndroidRoot "local.properties"
$sdkEscaped = ($sdk -replace '\\', '\\')
Set-Content -Path $localProps -Value "sdk.dir=$($sdk -replace '\\', '/')"
Write-Host "Wrote $localProps"

Push-Location $AndroidRoot
try {
  Write-Host "Building release APK + androidTest APK (may take 5-15 min first time)..." -ForegroundColor Yellow
  .\gradlew.bat :app:assembleRelease :app:assembleReleaseAndroidTest
} finally {
  Pop-Location
}

$appApk = Join-Path $AndroidRoot "app\build\outputs\apk\release\app-release.apk"
$testApk = Join-Path $AndroidRoot "app\build\outputs\apk\androidTest\release\app-release-androidTest.apk"

if (-not (Test-Path $appApk)) { throw "Build failed - app APK missing: $appApk" }
if (-not (Test-Path $testApk)) { throw "Build failed - test APK missing: $testApk" }

Write-Host ""
Write-Host "SUCCESS - upload these to Firebase Test Lab:" -ForegroundColor Green
Write-Host "  App APK:  $appApk"
Write-Host "  Test APK: $testApk"
Write-Host ""
Write-Host "Open folder:" -ForegroundColor Cyan
Write-Host "  explorer `"$(Split-Path $testApk -Parent)`""
