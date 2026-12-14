# SkillHour Desktop (Windows)

Windows desktop app for **SkillHour by Viswam Edutech** — same UI as the web and mobile apps.

## End users — install SkillHour

See **[INSTALL.md](./INSTALL.md)** for step-by-step setup instructions.

**Recommended file to distribute:** `release\SkillHour-Setup-1.0.0.exe`

| What | Default location |
|------|------------------|
| Installed program | `%LOCALAPPDATA%\Programs\SkillHour\` |
| App data (login, offline downloads) | `%APPDATA%\viswam-lms-desktop\` |

---

## Developers — build the installer

### Requirements

- Windows 10/11 (64-bit)
- Node.js 20+ and npm

### One-command build

```powershell
cd "d:\Viswam-LMS-\viswam-desktop"
.\build-win.ps1
```

### Output files

| File | Purpose |
|------|---------|
| `release\SkillHour-Setup-1.0.0.exe` | **NSIS installer** — step-by-step wizard (recommended) |
| `release\SkillHour-Portable-1.0.0-x64.exe` | Portable — run without installing |
| `release\win-unpacked\SkillHour.exe` | Unpacked folder (testing) |

### Build commands

```powershell
npm install
npm run generate-icon      # SkillHour icon from client/public/skillhour.jpeg
npm run build:client       # Bundle web UI → web-dist/
npm run build:win          # Setup installer only
npm run build:win:portable # Portable EXE only
npm run build:win:all      # Both installer + portable
```

---

## Quick start (development, no EXE)

```powershell
cd "d:\Viswam-LMS-\viswam-desktop"
npm install
npm start
```

---

## Configuration

Copy `.env.example` → `.env` for local overrides. See `.env.example` for variables.

Default production API: `https://skillhour-api-production.up.railway.app` placeholder until the real HTTPS domain is set (proxied as same-origin `/api` in bundled mode). Packaged builds refuse plain-HTTP targets (HUI-018).

---

## Architecture

```
viswam-desktop/
  electron/main.cjs     # Window, menu, API proxy, OTT offline
  electron/preload.cjs  # window.viswamDesktop bridge
  build/icon.ico        # Windows app + installer icon
  build/installer.nsh   # NSIS welcome/finish text
  web-dist/             # Bundled SPA (gitignored)
  release/              # Built installers (gitignored)
  INSTALL.md            # End-user install guide
```

---

## NSIS installer options

Configured in `package.json` → `build.nsis`:

- Multi-step wizard (not one-click)
- User can change install directory
- Desktop + Start Menu shortcut: **SkillHour**
- Launch SkillHour after install
- App data preserved on uninstall

If NSIS build fails with symbolic-link errors on Windows, run the terminal as Administrator or use the portable EXE.
