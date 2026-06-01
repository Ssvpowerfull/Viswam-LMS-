# Run from backend folder: .\scripts\run-mongo-migration.ps1
# Set URIs first (do not commit passwords):
#   $env:SOURCE_MONGO_URI = "mongodb+srv://OLD_USER:OLD_PASS@..."
#   $env:TARGET_MONGO_URI = "mongodb+srv://NEW_USER:NEW_PASS@..."
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot\..

if (-not $env:SOURCE_MONGO_URI -or -not $env:TARGET_MONGO_URI) {
  Write-Host "Set SOURCE_MONGO_URI and TARGET_MONGO_URI, then run again."
  exit 1
}

Write-Host "Starting migration..."
npm run migrate:mongo
