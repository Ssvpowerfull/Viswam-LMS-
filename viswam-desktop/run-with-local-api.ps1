# Run VISWAM LMS Desktop against your LOCAL backend (localhost:5000).
# Use when DigitalOcean API is down or you are testing latest backend code.
$ErrorActionPreference = 'Stop'

$env:VISWAM_API_URL = 'http://localhost:5000'
$env:VISWAM_USE_BUNDLED_WEB = '1'

$exe = Join-Path $PSScriptRoot 'release\VISWAM-LMS-1.0.0-x64.exe'
if (Test-Path $exe) {
  Write-Host "Starting desktop EXE → API $env:VISWAM_API_URL" -ForegroundColor Green
  Start-Process -FilePath $exe
} else {
  Write-Host "EXE not found. Running npm start instead…" -ForegroundColor Yellow
  Set-Location $PSScriptRoot
  npm start
}
