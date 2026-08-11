# Deploy VISWAM LMS backend to DigitalOcean from your PC (no GitHub needed).
# Usage:
#   cd "E:\Vishwam LMS\backend"
#   powershell -ExecutionPolicy Bypass -File .\scripts\deploy-digitalocean.ps1

param(
  [string]$DropletIp = "68.183.90.4",
  [string]$RemoteUser = "root",
  [string]$RemoteDir = "/var/www/viswam-backend"
)

$ErrorActionPreference = "Stop"
$BackendRoot = Split-Path $PSScriptRoot -Parent

if (-not (Test-Path "$BackendRoot\index.js")) {
  throw "Run from backend folder. Missing index.js"
}
$hasEnv = Test-Path "$BackendRoot\.env"
if (-not $hasEnv) {
  Write-Host "Warning: .env not found locally. You must create $RemoteDir/.env on the server after deploy." -ForegroundColor Yellow
}

$ZipPath = Join-Path $env:TEMP "viswam-backend-deploy.tar.gz"
$Stage = Join-Path $env:TEMP "viswam-backend-stage"
$Remote = "${RemoteUser}@${DropletIp}"

Write-Host "Packaging backend..." -ForegroundColor Cyan
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
New-Item -ItemType Directory -Path $Stage | Out-Null

$exclude = @('node_modules', '.git', '.env.backup')
Get-ChildItem -Path $BackendRoot -Force | Where-Object { $exclude -notcontains $_.Name } | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination (Join-Path $Stage $_.Name) -Recurse -Force
}
# tar preserves forward slashes — Compress-Archive breaks paths on Linux unzip
Push-Location $Stage
tar -czf $ZipPath .
Pop-Location

Write-Host "Uploading to $Remote (enter droplet password if asked)..." -ForegroundColor Cyan
ssh $Remote "mkdir -p $RemoteDir"
scp $ZipPath "${Remote}:/root/viswam-backend-deploy.tar.gz"
if ($hasEnv) {
  scp "$BackendRoot\.env" "${Remote}:${RemoteDir}/.env"
}

$install = @(
  'set -e',
  'export DEBIAN_FRONTEND=noninteractive',
  'apt-get update -qq',
  'apt-get install -y curl',
  'if ! command -v node >/dev/null; then',
  '  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -',
  '  apt-get install -y nodejs',
  'fi',
  'command -v pm2 >/dev/null || npm install -g pm2',
  "cd $RemoteDir",
  'tar -xzf /root/viswam-backend-deploy.tar.gz',
  'npm install --omit=dev',
  'pm2 delete viswam-api 2>/dev/null || true',
  'if [ -f ecosystem.config.cjs ]; then pm2 start ecosystem.config.cjs; else OMR_PYTHON_BIN=/opt/omr-venv/bin/python pm2 start index.js --name viswam-api --update-env; fi',
  'pm2 save',
  'echo "=== OMR python ==="',
  'pm2 env 0 2>/dev/null | grep -i OMR_PYTHON || true',
  '(/opt/omr-venv/bin/python -c "import cv2,numpy; print(cv2.__version__)" 2>&1) || (python3 -c "import cv2,numpy; print(cv2.__version__)" 2>&1) || echo "WARNING: OpenCV missing - OMR scans will fail"',
  'ufw allow 5000/tcp 2>/dev/null || true',
  'ufw allow OpenSSH 2>/dev/null || true',
  'ufw --force enable 2>/dev/null || true',
  'sleep 3',
  'echo "=== Local health ==="',
  'curl -s http://127.0.0.1:5000/api/health; echo',
  'echo "=== Listening on 5000 ==="',
  'ss -tlnp 2>/dev/null | grep 5000 || netstat -tlnp 2>/dev/null | grep 5000 || true',
  'echo "IMPORTANT: In DigitalOcean dashboard -> Droplet -> Networking -> Firewalls: allow inbound TCP 5000 from all sources (0.0.0.0/0). Vercel web login needs this too."',
  'pm2 status'
) -join "`n"

$install | ssh $Remote "bash -s"

Write-Host ""
Write-Host "Deployed. Test: http://${DropletIp}:5000/api/health" -ForegroundColor Green
