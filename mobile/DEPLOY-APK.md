# Deploy Android APK (VISWAM LMS Mobile)

Production API URLs are baked in via **eas.json** (not `mobile/.env`).

| Variable | Production value |
|----------|------------------|
| `EXPO_PUBLIC_API_URL` | `http://206.189.179.75:5000` |
| `EXPO_PUBLIC_WEB_APP_URL` | `https://viswam-lms-frontend.vercel.app` |
| `EXPO_PUBLIC_ABACUS_API_URL` | `https://viswam-abacus-backend-production.up.railway.app` |

## Before you build

1. Deploy latest **abacus-backend** to Railway (Abacus login fixes).
2. Ensure teachers/students exist in the **production** database (same Mongo as Railway).

## Build APK (install on any Android phone)

```bash
cd mobile
npm install
eas login
npm run build:apk:wait
```

Or start the build and download later from [expo.dev](https://expo.dev):

```bash
npm run build:apk
```

When the build finishes, open the project on Expo → **Builds** → download the `.apk` → install on the phone (allow “Install unknown apps” if prompted).

## Play Store (AAB, not APK)

```bash
npm run build:android
```

Change `eas.json` → `production.android.buildType` to `"app-bundle"` if Google Play requires AAB.

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Abacus “Invalid credentials” on APK | Reset password in web Abacus Management; redeploy Railway abacus-backend. |
| Cannot reach LMS API | Server `206.189.179.75:5000` must be running and reachable from the phone’s network. |
| Build uses LAN IP | Remove `mobile/.env` from EAS upload; use `.easignore` (already configured). |
