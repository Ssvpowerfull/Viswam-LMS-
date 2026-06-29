# Build VISWAM LMS Windows portable EXE (no code-signing certificate required)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$env:CSC_IDENTITY_AUTO_DISCOVERY = 'false'

Write-Host 'Installing dependencies...' -ForegroundColor Cyan
npm install

Write-Host 'Building web bundle for desktop (same-origin /api proxy to production VPS)...' -ForegroundColor Cyan
$env:VITE_MEDIA_BASE_URL = 'http://68.183.90.4:5000'
Remove-Item Env:VITE_API_URL_PROD -ErrorAction SilentlyContinue
npm run build:client

Write-Host 'Building portable EXE...' -ForegroundColor Cyan
npx electron-builder --win portable

Write-Host ''
Write-Host 'Done. Run:' -ForegroundColor Green
Write-Host '  release\VISWAM-LMS-1.0.0-x64.exe'
Write-Host 'Or unpacked:' -ForegroundColor Green
Write-Host '  release\win-unpacked\VISWAM LMS.exe'
