# VISWAM LMS Desktop (Windows `.exe`)

Separate folder from `client/` (web) and `mobile/` (Android). The desktop app is a **Windows shell** around the **same web UI** you use on Vercel and inside the mobile WebView.

## Default mode (recommended)

Loads **`https://viswam-lms-frontend.vercel.app`** — same screens, login, super admin, school admin, student, Abacus, OTT rules as the website. No duplicate UI code.

> **OTT (stream + offline downloads)** works in the desktop app for **students, teachers, and admins** — same APIs as the Android app. The website shows an in-app-only gate for OTT.

## Requirements

- Windows 10/11 (64-bit)
- Node.js 20+ and npm
- Internet (for default live-web mode)

## Quick start (run without building EXE)

```powershell
cd "E:\Vishwam LMS\viswam-desktop"
npm install
npm start
```

## Build Windows `.exe`

```powershell
cd "E:\Vishwam LMS\viswam-desktop"
.\build-win.ps1
```

Or manually:

```powershell
npm install
$env:CSC_IDENTITY_AUTO_DISCOVERY='false'
npm run build:win
```

Output (after a successful build):

| File | What it is |
|------|------------|
| `release\VISWAM-LMS-1.0.0-x64.exe` | **Portable EXE** — double-click to run (recommended) |
| `release\win-unpacked\VISWAM LMS.exe` | Unpacked app folder (same app, for testing) |

First build downloads Electron (~150MB); allow a few minutes.

If NSIS installer fails with “symbolic link” errors on Windows, use the portable EXE above (already the default).

## Optional: bundled web inside the EXE

If you want the UI files embedded (still needs network for API):

```powershell
# From viswam-desktop — copies ../client/dist → web-dist
npm run build:client

# In .env:
# VISWAM_USE_BUNDLED_WEB=1

npm run build:win
```

Set API URL when building the client bundle (Abacus uses the same backend):

```powershell
$env:VITE_API_URL_PROD="http://68.183.90.4:5000"
npm run build:client
```

## Configuration (`.env`)

Copy `.env.example` → `.env`:

| Variable | Purpose |
|----------|---------|
| `VISWAM_WEB_APP_URL` | Web app URL (default: Vercel production) |
| `VISWAM_API_URL` | LMS API (port 5000) — same-origin `/api` proxy in bundled mode; includes Abacus |
| `VISWAM_START_PATH` | Initial path, e.g. `/login` |
| `VISWAM_USE_BUNDLED_WEB` | `1` = use `web-dist/` instead of live URL |
| `VISWAM_WEB_APP_URL=http://localhost:5173` | Dev against local Vite |

## Dev

```powershell
npm run dev
```

Opens DevTools and the configured URL.

## Architecture

```
viswam-desktop/
  electron/main.cjs    # Window + menu + URL loader
  electron/preload.cjs # window.viswamDesktop flag
  config.default.json
  web-dist/            # optional bundled SPA (gitignored)
  release/             # built .exe (gitignored)
```

This project does **not** replace the Android app; it complements it for PC users who want the full web experience in a desktop window.
