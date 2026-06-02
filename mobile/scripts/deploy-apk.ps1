# Submit Android APK build to EAS (abhiram2005 / viswam-lms).
# Track progress: https://expo.dev/accounts/abhiram2005/projects/viswam-lms/builds

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "Checking Expo login..." -ForegroundColor Cyan
eas whoami
if ($LASTEXITCODE -ne 0) {
  Write-Host "Run: eas login" -ForegroundColor Yellow
  exit 1
}

Write-Host "`nStarting Android APK build (cloud queue may take a while on free tier)..." -ForegroundColor Cyan
eas build --platform android --profile apk --non-interactive --no-wait

if ($LASTEXITCODE -eq 0) {
  Write-Host "`nBuild submitted. Open:" -ForegroundColor Green
  Write-Host "https://expo.dev/accounts/abhiram2005/projects/viswam-lms/builds" -ForegroundColor Green
  Write-Host "`nWhen status is Finished, download the .apk and install on Android." -ForegroundColor Green
}
