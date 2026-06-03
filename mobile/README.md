# VISWAM LMS — Mobile (Expo)

Premium mobile client for **Vishwam LMS**. Uses the **same backend** as `client/` and `backend/` — no duplicate API.

## APK (install on any Android phone)

Step-by-step: **[DEPLOY-APK.md](./DEPLOY-APK.md)**

```bash
cd mobile
eas login
npm run build:apk
```

Download the `.apk` from [expo.dev](https://expo.dev) when the build finishes.

## Production builds (App Store / Play Store)

See **[PRODUCTION.md](./PRODUCTION.md)** for EAS build, env vars, and release checklist.

```bash
cd mobile
eas login
npm run build:android   # Google Play AAB (not APK)
```

## API URL (aligned with web)

Default production API (same as web `VITE_API_URL_PROD`):

`http://206.189.179.75:5000`

Set in `mobile/.env`:

```env
EXPO_PUBLIC_API_URL=http://206.189.179.75:5000
```

For **local backend** on a physical phone, use your PC LAN IP (not `localhost`).

## Run with Expo Go

This project uses **Expo SDK 54**, matching the current **Expo Go** app from the App Store / Play Store.

1. Configure API (see above), then:

   ```bash
   cd mobile
   npm install
   npx expo start -c
   ```

2. Scan the QR code with **Expo Go** (updated app).

### Without a phone (quick test)

```bash
npx expo start --web
```

Opens in the browser at `http://localhost:8081` — no Expo Go version check.

### Troubleshooting

| Error | Fix |
|--------|-----|
| `Asset not found: assets/icon.png` | Fixed: `assets/icon.png` is copied from `assets/images/icon.png`. Run `npx expo start -c`. |
| Incompatible with Expo Go | SDK must match Expo Go (currently **54**). Run `npm install` in `mobile/` then `npx expo start -c`. |
| Cannot reach API on phone | Set `EXPO_PUBLIC_API_URL` to `http://206.189.179.75:5000` or your PC LAN IP (not `localhost`). |
| `EXPO_ROUTER_APP_ROOT` / bundling failed | Run from `mobile/` folder. Ensure local `babel-preset-expo@~54` is installed (`npm install`). Do not rely on a global old Babel preset. Then `npx expo start -c`. |

## Full web client inside the app

Most LMS screens load the **same web app** as the browser (`EXPO_PUBLIC_WEB_APP_URL`, default production Vercel). Your native login token is injected into the WebView so you get **identical UI** to the website (content studio, analytics, OTT studio, school workspace, student dashboard, etc.).

```env
EXPO_PUBLIC_WEB_APP_URL=https://viswam-lms-frontend.vercel.app
```

Copy from [`.env.example`](./.env.example). Use your PC LAN IP only for **local** dev (`http://192.168.x.x:5173`). Production builds must use the Vercel URL above.

## Roles (same login as web)

| Role | Mobile screens |
|------|----------------|
| **Student** | Web: Home (`/dashboard`), Learn, OTT, Profile. **Native:** Periods list + period detail (inline PDF/video) |
| **School admin** | Web: full `/admin/dashboard`, OTT, profile |
| **Teacher** | Web: full `/teacher/dashboard` |
| **Super admin** | Web: command center + every module (content studio, schools, products, analytics, …) |
| **Abacus teacher** (school username) | Overview, Students, Teacher Tool, Digital, Physical |
| **Abacus student** (school username) | Overview, Digital, Physical, Assessment, Results |
| **Super admin → Abacus** | Full web Abacus management (schools, teachers, students, catalog) |

Auth: `POST /api/auth/login` → token in **expo-secure-store**. Abacus portal users log in via the Abacus API (`EXPO_PUBLIC_ABACUS_API_URL`).

### Abacus on mobile (native)

Abacus uses **native screens** (same mint UI as student/super-admin modules), calling the Abacus API directly:

```env
EXPO_PUBLIC_ABACUS_API_URL=http://192.168.x.x:5001
```

No web client required for Abacus on phone. Run `abacus-backend` (5001), then `npx expo start -c` in `mobile/`.

## Parity with web (recent)

| Web | Mobile |
|-----|--------|
| LMS API URL | `EXPO_PUBLIC_API_URL` / `src/lib/api.ts` |
| Super-admin SPA sections | `LmsWebView` + `sessionStorage.superAdminRestoreView` |
| Content studio / OTT studio / analytics | WebView → `/super-admin/dashboard` |
| School workspace `/super-admin/schools/:id` | WebView |
| Student dashboard, learning paths, OTT | WebView |
| Admin / teacher dashboards | WebView |
| Period detail (offline-friendly) | Native `PeriodDetailView` + `InlineContentPreview` |

## Project layout

```
mobile/
  app/           # expo-router screens
  src/
    lib/         # api, auth, ott, periods, learning-path-content
    components/  # PeriodDetailView, InlineContentPreview, …
    theme.ts
```

## Docs

- OTT behavior: `../docs/VISWAM_OTT_LMS_GUIDE.md`
- Product roadmap: `../docs/VISWAM_ROADMAP.md`
