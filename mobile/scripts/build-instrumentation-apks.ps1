#Requires -Version 5.1
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$MobileRoot = Split-Path -Parent $PSScriptRoot
$AndroidRoot = Join-Path $MobileRoot "android"

function Resolve-JavaHome {
  if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
    return $env:JAVA_HOME
  }
  $candidates = @(
    "C:\Program Files\Microsoft\jdk-17*",
    "C:\Program Files\Eclipse Adoptium\jdk-17*",
    "C:\Program Files\Java\jdk-17*",
    "$env:ProgramFiles\Android\Android Studio\jbr"
  )
  foreach ($pattern in $candidates) {
    $hit = Get-ChildItem $pattern -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if ($hit -and (Test-Path (Join-Path $hit.FullName "bin\java.exe"))) {
      return $hit.FullName
    }
  }
  throw "JDK 17+ required. Install with: winget install Microsoft.OpenJDK.17"
}

if (-not (Test-Path (Join-Path $AndroidRoot "app\build.gradle"))) {
  & (Join-Path $MobileRoot "scripts\setup-android-instrumentation.ps1")
}

$env:JAVA_HOME = Resolve-JavaHome
$env:Path = "$env:JAVA_HOME\bin;" + $env:Path
Write-Host "Using JAVA_HOME=$env:JAVA_HOME"

Push-Location $AndroidRoot
try {
  .\gradlew.bat :app:assembleRelease :app:assembleReleaseAndroidTest
} finally {
  Pop-Location
}

$appApk = Join-Path $AndroidRoot "app\build\outputs\apk\release\app-release.apk"
$testApk = Join-Path $AndroidRoot "app\build\outputs\apk\androidTest\release\app-release-androidTest.apk"

Write-Host ""
Write-Host "App APK:  $appApk"
Write-Host "Test APK: $testApk"
