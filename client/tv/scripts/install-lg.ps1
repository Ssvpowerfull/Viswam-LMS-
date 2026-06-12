# Install SkillHour TV IPK on LG webOS TV (Developer Mode required).
# Usage: .\tv\scripts\install-lg.ps1 -DeviceName myTV
param(
  [string]$DeviceName = "myTV"
)

$ErrorActionPreference = "Stop"
$ClientRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$Ipk = Join-Path $ClientRoot "tv\dist\com.viswamedutech.skillhour.tv_1.0.0_all.ipk"

if (-not (Test-Path $Ipk)) {
  Write-Host "IPK not found. Run: npm run tv:package" -ForegroundColor Red
  exit 1
}

$ares = Get-Command ares-install -ErrorAction SilentlyContinue
if (-not $ares) {
  Write-Host "webOS CLI not in PATH. Install:" -ForegroundColor Yellow
  Write-Host "  npm install -g @webos-tools/cli"
  Write-Host ""
  Write-Host "Then register your TV:" -ForegroundColor Yellow
  Write-Host "  ares-setup-device"
  Write-Host ""
  Write-Host "Manual install:" -ForegroundColor Cyan
  Write-Host "  ares-install -d $DeviceName `"$Ipk`""
  exit 1
}

Write-Host "Installing to LG TV device: $DeviceName" -ForegroundColor Green
ares-install -d $DeviceName $Ipk
if ($LASTEXITCODE -eq 0) {
  Write-Host "Installed. Launch with:" -ForegroundColor Green
  Write-Host "  ares-launch -d $DeviceName com.viswamedutech.skillhour.tv"
}
