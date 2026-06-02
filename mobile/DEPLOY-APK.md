# Build & install VISWAM LMS APK (step by step)

Use this guide to create an **`.apk`** file you can install on Android phones (no Google Play required).

For **Google Play**, use the AAB flow at the bottom of this file.

---

## What you need

| Requirement | Notes |
|-------------|--------|
| **Windows/Mac/Linux** | Build runs in the cloud; your PC only uploads the project |
| **Node.js 18+** | [nodejs.org](https://nodejs.org) |
| **Expo account (free)** | [expo.dev/signup](https://expo.dev/signup) |
| **Internet** | EAS Build runs on Expo servers (~10–20 min) |

You do **not** need Android Studio installed for cloud APK builds.

---

## Step 1 — Open the mobile project

```powershell
cd d:\Viswam-LMS-\mobile
```

---

## Step 2 — Install dependencies

```powershell
npm install
```

---

## Step 3 — Install EAS CLI and log in

```powershell
npm install -g eas-cli
eas login
```

- Browser opens → sign in with your Expo account.
- If you don’t have a project linked yet, that’s OK; `app.config.ts` already has the EAS project id.

---

## Step 4 — Set production URLs (important)

Your **`.env`** is used only for local `expo start`. The **APK** gets URLs from `eas.json` → profile **`apk`**.

Default values (already in `eas.json`):

```env
EXPO_PUBLIC_API_URL=http://206.189.179.75:5000
EXPO_PUBLIC_WEB_APP_URL=https://viswam-lms-frontend.vercel.app
EXPO_PUBLIC_ABACUS_API_URL=https://viswam-abacus-backend-production.up.railway.app
```

To change them for a build, edit `eas.json` under `build.apk.env`, or set secrets in [expo.dev](https://expo.dev) → your project → **Environment variables**.

**Do not** use `localhost` or `192.168.x.x` in the APK — phones cannot reach your PC.

---

## Step 5 — Start the APK build

```powershell
npm run build:apk
```

Or:

```powershell
eas build --platform android --profile apk
```

**First time only**, EAS may ask:

1. **Generate a new Android Keystore?** → Choose **Yes** (Expo stores it for future updates).
2. **Credentials** → Let Expo manage them unless you already have your own keystore.

The terminal prints a link like:

`https://expo.dev/accounts/<you>/projects/viswam-lms/builds/<id>`

Wait until status is **Finished** (often 10–20 minutes).

---

## Step 6 — Download the APK

1. Open the build link from the terminal (or go to [expo.dev](https://expo.dev) → **viswam-lms** → **Builds**).
2. Click the finished **Android** build.
3. Click **Download** → save the `.apk` file (e.g. `build-xxxxx.apk`).

---

## Step 7 — Install on an Android phone

1. Copy the APK to the phone (USB, Google Drive, WhatsApp, etc.).
2. On the phone: **Settings → Security** → allow **Install unknown apps** for Files/Chrome (wording varies by brand).
3. Open the APK file → **Install**.
4. Open **VISWAM LMS** → log in with your real account.

**Test:** Login, open a WebView screen (dashboard), open native Abacus practice, move beads (sound on device).

---

## Step 8 — Share the APK with others

- Send the same `.apk` file; they install like Step 7.
- For many users or updates, prefer **Google Play** (AAB) below.

**Updates:** Bump `version` in `app.config.ts`, run `npm run build:apk` again, distribute the new APK. Keep the same Expo-managed keystore so Android treats it as an update.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `eas: command not found` | Run `npm install -g eas-cli` or use `npx eas build ...` |
| Build fails “icon not found” | Add files under `mobile/assets/images/` (see `app.config.ts`) |
| App opens but WebView blank | Rebuild with `EXPO_PUBLIC_WEB_APP_URL=https://viswam-lms-frontend.vercel.app` in `eas.json` |
| Cannot login / network error | Phone needs internet; API must be `http://206.189.179.75:5000` (or your live API) |
| `Install blocked` | Enable unknown sources / “Install unknown apps” for your file manager |

---

## Optional — Google Play (AAB, not APK)

Play Store requires **AAB**, not APK:

```powershell
npm run build:android
```

After build finishes:

```powershell
npm run submit:android
```

You need a [Google Play Console](https://play.google.com/console) account ($25 one-time), app listing, and privacy policy URL.

---

## Quick command reference

```powershell
cd d:\Viswam-LMS-\mobile
npm install
eas login
npm run build:apk
# → download .apk from expo.dev → install on phone
```

---

## Version for each new APK

1. Edit `app.config.ts` → `version: "1.0.1"` (example).
2. Edit `android.versionCode` (integer, must increase each release), e.g. `2`.
3. Run `npm run build:apk` again.
