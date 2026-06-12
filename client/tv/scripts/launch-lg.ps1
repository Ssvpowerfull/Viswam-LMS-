# Launch SkillHour TV on LG webOS device.
param(
  [string]$DeviceName = "myTV"
)

$ares = Get-Command ares-launch -ErrorAction SilentlyContinue
if (-not $ares) {
  Write-Host "Install webOS CLI: npm install -g @webos-tools/cli" -ForegroundColor Yellow
  Write-Host "Then: ares-launch -d $DeviceName com.viswamedutech.skillhour.tv"
  exit 1
}

ares-launch -d $DeviceName com.viswamedutech.skillhour.tv
