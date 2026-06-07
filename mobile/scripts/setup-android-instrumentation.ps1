#Requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$MobileRoot = Split-Path -Parent $PSScriptRoot
$AndroidRoot = Join-Path $MobileRoot "android"
$AppGradle = Join-Path $AndroidRoot "app\build.gradle"
$TestSrc = Join-Path $MobileRoot "android-test\java\com\akhilesh26\viswamlms"
$TestDest = Join-Path $AndroidRoot "app\src\androidTest\java\com\akhilesh26\viswamlms"
$Snippet = Join-Path $MobileRoot "android-test\gradle\instrumentation-dependencies.gradle"

if (-not (Test-Path $AndroidRoot)) {
  Write-Host "android/ not found - running expo prebuild..."
  Push-Location $MobileRoot
  npx expo prebuild --platform android --no-install
  Pop-Location
}

if (-not (Test-Path $AppGradle)) {
  throw "Missing $AppGradle - run: npx expo prebuild --platform android"
}

Write-Host "Copying instrumentation tests to $TestDest"
New-Item -ItemType Directory -Force -Path $TestDest | Out-Null
Copy-Item -Path (Join-Path $TestSrc "*.kt") -Destination $TestDest -Force

$marker = "// VISWAM_ANDROID_INSTRUMENTATION"
$gradle = Get-Content $AppGradle -Raw

if ($gradle -notmatch "testInstrumentationRunner") {
  $gradle = $gradle -replace "(defaultConfig\s*\{)", "`$1`n        testInstrumentationRunner `"androidx.test.runner.AndroidJUnitRunner`""
  Write-Host "Added testInstrumentationRunner to defaultConfig."
}

if ($gradle -notmatch [regex]::Escape($marker)) {
  $snippet = Get-Content $Snippet -Raw
  $gradle = $gradle -replace "(dependencies\s*\{)", "`$1`n$marker`n$snippet"
  Set-Content -Path $AppGradle -Value $gradle -NoNewline
  Write-Host "Patched $AppGradle with Espresso androidTest dependencies."
} else {
  Set-Content -Path $AppGradle -Value $gradle -NoNewline
  Write-Host "Gradle already contains instrumentation block - skipping dependency patch."
}

Write-Host "Done. Build test APK with:"
Write-Host "  cd android"
Write-Host "  .\gradlew.bat :app:assembleRelease :app:assembleReleaseAndroidTest"
