FROM node:20-bookworm-slim

WORKDIR /app

# Python + OpenCV for the OMR bubble-sheet scanner (backend/scripts/omr).
# Debian base (not alpine) so opencv-python-headless installs from prebuilt
# wheels instead of needing a from-source musl build.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 python3-pip python3-venv libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev

COPY requirements.txt ./
RUN python3 -m venv /opt/omr-venv \
  && /opt/omr-venv/bin/pip install --no-cache-dir -r requirements.txt
ENV OMR_PYTHON_BIN=/opt/omr-venv/bin/python3

COPY . .

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "index.js"]
