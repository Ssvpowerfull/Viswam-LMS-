#!/bin/bash
# Run ON the droplet after uploading viswam-backend-deploy.zip to /root/
#   bash install-on-server.sh

set -e
REMOTE_DIR="/var/www/viswam-backend"

apt-get update -qq
apt-get install -y unzip curl
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2

mkdir -p "$REMOTE_DIR"
cd "$REMOTE_DIR"
unzip -o -q /root/viswam-backend-deploy.zip
npm install --omit=dev

# OMR scanner needs OpenCV + NumPy in the system Python used by Node.
apt-get install -y python3 python3-pip python3-venv 2>/dev/null || true
python3 -m pip install --upgrade pip
python3 -m pip install -r requirements.txt

pm2 delete viswam-api 2>/dev/null || true
pm2 start index.js --name viswam-api
pm2 save
ufw allow 5000/tcp 2>/dev/null || true
sleep 2
curl -s http://127.0.0.1:5000/api/health
echo ""
curl -s http://127.0.0.1:5000/api/health/omr
echo ""
python3 -c "import cv2,numpy; print('omr-python-ok', numpy.__version__)"
pm2 status
