# Build SkillHour Windows installer + portable EXE (no code-signing certificate required)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

Write-Host 'Installing dependencies...' -ForegroundColor Cyan
npm install

Write-Host 'Generating SkillHour app icon...' -ForegroundColor Cyan
npm run generate-icon

Write-Host 'Building web bundle for desktop (same-origin /api proxy to production VPS)...' -ForegroundColor Cyan
$env:VITE_MEDIA_BASE_URL = 'https://skillhour-api-production.up.railway.app'  # HUI-018: HTTPS only; real domain pending (B1)
Remove-Item Env:VITE_API_URL_PROD -ErrorAction SilentlyContinue
npm run build:client

Write-Host 'Building SkillHour Setup installer + portable EXE...' -ForegroundColor Cyan
npm run build:win:all

Write-Host ''
Write-Host 'Done. Distribute to users:' -ForegroundColor Green
Write-Host '  release\SkillHour-Setup-1.0.0.exe     (recommended — step-by-step installer)'
Write-Host '  release\SkillHour-Portable-1.0.0-x64.exe  (optional — no install, run directly)'
Write-Host ''
Write-Host 'End-user install guide:' -ForegroundColor Green
Write-Host '  INSTALL.md'
