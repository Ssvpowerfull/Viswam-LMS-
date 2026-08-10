# Deploy backend to DigitalOcean (68.183.90.4)

GitHub clone often fails (private repo / 403). **Upload from your PC instead.**

## Step 1 — On your Windows PC (PowerShell)

```powershell
cd "E:\Vishwam LMS\backend"

# Create zip (no node_modules)
$stage = "$env:TEMP\viswam-backend-stage"
$zip = "$env:TEMP\viswam-backend-deploy.zip"
Remove-Item $stage,$zip -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $stage | Out-Null
Get-ChildItem -Force | Where-Object { $_.Name -notin @('node_modules','.git') } |
  ForEach-Object { Copy-Item $_.FullName "$stage\$($_.Name)" -Recurse -Force }
Compress-Archive -Path "$stage\*" -DestinationPath $zip -Force

# Upload (enter droplet password when asked)
scp $zip root@68.183.90.4:/root/viswam-backend-deploy.zip
scp .env root@68.183.90.4:/var/www/viswam-backend/.env
```

Or run the automated script:

```powershell
powershell -ExecutionPolicy Bypass -File "E:\Vishwam LMS\backend\scripts\deploy-digitalocean.ps1"
```

## Step 2 — On DigitalOcean web console

Paste this entire block:

```bash
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y unzip curl
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt-get install -y nodejs
npm install -g pm2

mkdir -p /var/www/viswam-backend
cd /var/www/viswam-backend
unzip -o -q /root/viswam-backend-deploy.zip

# If .env missing, create it:
# nano .env

npm install --omit=dev
# OMR bubble scanner (Python)
apt-get install -y python3 python3-pip 2>/dev/null || true
python3 -m pip install -r requirements.txt
pm2 delete viswam-api 2>/dev/null || true
pm2 start index.js --name viswam-api
pm2 save
pm2 startup
ufw allow 5000/tcp
curl http://127.0.0.1:5000/api/health
curl http://127.0.0.1:5000/api/health/omr
python3 -c "import cv2,numpy; print('omr-python-ok')"
```

## Step 3 — MongoDB Atlas

Network Access → Add IP: `68.183.90.4`

## Fix “No module named numpy” (OMR upload fails)

On the droplet console:

```bash
cd /var/www/viswam-backend
python3 -m pip install -r requirements.txt
pm2 restart viswam-api
python3 -c "import cv2,numpy; print('ok', numpy.__version__)"
curl -s http://127.0.0.1:5000/api/health/omr
```

## `.env` on server

```env
PORT=5000
NODE_ENV=production
MONGO_URI=mongodb+srv://USER:PASS@cluster.mongodb.net/Vishwam-LMS?appName=Cluster0
JWT_SECRET=your-secret
```

Copy values from `E:\Vishwam LMS\backend\.env` on your PC.

## Test

Browser or PC: `http://68.183.90.4:5000/api/health`
OMR Python: `http://68.183.90.4:5000/api/health/omr` (should show `pythonOk: true`)
