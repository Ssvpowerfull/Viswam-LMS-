# SkillHour TV — What we did vs what YOU do

## Already done (in this project)

| Item | Location |
|------|----------|
| TV app UI (login + OTT) | `client/src/tv/` |
| LG webOS app folder | `client/tv/lg/` |
| Samsung Tizen app folder | `client/tv/samsung/` |
| **LG installer (.ipk)** | `client/tv/dist/com.viswamedutech.skillhour.tv_1.0.0_all.ipk` |
| **Samsung installer (.wgt)** | `client/tv/dist/skillhour-tv-unsigned.wgt` (unsigned) |
| API URL in TV build | `VITE_API_URL_PROD=https://<api-domain>` — required; the build refuses plain HTTP (HUI-020) |

Rebuild anytime:

```bash
cd client
npm run tv:package
npm run tv:verify
```

---

## YOU do this — LG webOS TV

### Step 1 — On the LG TV (one time)

1. Open **LG Content Store** → search **Developer Mode** → install it.
2. Open **Developer Mode** app.
3. Turn **ON**.
4. Enter your PC’s IP (same Wi‑Fi). Find PC IP: `ipconfig` → IPv4.
5. Note the **TV IP address** shown on screen.

### Step 2 — On your Windows PC (one time)

```bash
npm install -g @webos-tools/cli
ares-setup-device
```

When prompted:

- **Device name:** `myTV` (or any name you like)
- **IP address:** your LG TV IP (e.g. `192.168.1.50`)
- **Port:** `9922` (default)
- **SSH user:** `prisoner`
- **Description:** leave default
- Follow prompts to accept the TV connection (check TV screen for passphrase)

Copy `client/tv/devices.example.json` → `client/tv/devices.json` and edit IPs if you want.

### Step 3 — Install SkillHour on LG TV

```bash
cd client
npm run tv:package
npm run tv:install:lg
```

Or manually:

```bash
ares-install -d myTV "e:\Vishwam LMS\client\tv\dist\com.viswamedutech.skillhour.tv_1.0.0_all.ipk"
ares-launch -d myTV com.viswamedutech.skillhour.tv
```

### Step 4 — Use the app

1. Connect the TV to a network that can reach the configured HTTPS API origin.
2. Open **SkillHour TV** on the TV.
3. Log in with **student / teacher / admin** account.
4. Browse OTT → **Watch now** (stream) or **Save to TV** (offline download).
5. **Downloads** tab — play or remove videos saved on this TV.

Videos download to **TV internal storage** (IndexedDB) — like mobile, not on a USB pendrive.

**Remote:** arrow keys + OK. Back = previous screen.

---

## YOU do this — Samsung Smart TV

Samsung needs **Tizen Studio** (we cannot install this for you).

### Step 1 — Install tools (one time on PC)

1. Download [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download).
2. In Package Manager install: **TV Extensions** + **Samsung Certificate Extension**.
3. Create a certificate: **Tools → Certificate Manager** → Samsung → TV → Distributor + Author.

### Step 2 — Sign the WGT

```bash
cd "e:\Vishwam LMS\client"
npm run tv:package
```

Then in Tizen Studio or CLI:

```bash
tizen package -t wgt -s YOUR_CERT_PROFILE_NAME -- "e:\Vishwam LMS\client\tv\dist\skillhour-tv-unsigned.wgt"
```

This creates a **signed** `.wgt` (required for real Samsung TVs).

### Step 3 — Enable developer mode on Samsung TV

1. Apps → **12345** on remote → Developer Mode **ON**.
2. Enter PC IP as host.
3. In Tizen Studio: **Device Manager** → add TV IP.

### Step 4 — Install

```bash
tizen install -n skillhour-tv-signed.wgt -t YOUR_TV_NAME
```

---

## YOU do this — Android TV (optional)

Uses the **mobile app**, not IPK/WGT:

```bash
cd mobile
eas build --platform android --profile production
```

Install APK on Android TV / Google TV box. See `mobile/tv/README.md`.

---

## Pendrive?

**No.** You cannot plug USB and run `.ipk` / `.wgt` directly. Install once from PC → app stays on TV.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| Login fails on TV | Check TV connectivity, the configured API origin and its certificate. |
| `ares-install` fails | Developer Mode ON; PC and TV same Wi‑Fi; run `ares-setup-device` again |
| Samsung install fails | WGT must be **signed**; unsigned file will not install |
| Black screen after launch | Rebuild: `npm run tv:package` |

---

## Quick command reference

```bash
cd client
npm run tv:verify          # check files exist
npm run tv:package         # rebuild ipk + wgt
npm run tv:install:lg      # install on LG (needs CLI + device)
npm run tv:launch:lg       # open app on LG
```
