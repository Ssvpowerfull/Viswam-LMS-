# SkillHour TV — Samsung (WGT) + LG (IPK)

TV builds come from the **web client**, not the Android APK.

```text
client/src/tv/          React TV UI (login + Viswam OTT)
client/tv/www/          Built static files (after npm run build:tv)
client/tv/samsung/      Tizen project → skillhour-tv.wgt
client/tv/lg/           webOS project → skillhour-tv.ipk
mobile/tv/              Android TV (APK from Expo — separate)
```

## Develop TV UI in browser

```bash
cd client
npm run dev:tv
```

Open `http://localhost:5174/tv/index.html#/tv/login` or test inside main app: `http://localhost:5173/tv/login?tv=1`

## Production build

```bash
cd client
npm run build:tv          # → tv/www/
npm run tv:sync           # copy www → samsung/ + lg/
npm run tv:package        # build + create .ipk and .wgt in tv/dist/
```

**Output files:**

| File | Path |
|------|------|
| LG IPK | `client/tv/dist/com.viswamedutech.skillhour.tv_1.0.0_all.ipk` |
| Samsung WGT (unsigned) | `client/tv/dist/skillhour-tv-unsigned.wgt` |

Set API URL for packaged TVs (edit before build):

```bash
VITE_API_URL_PROD=https://your-api.example.com npm run build:tv
```

## Samsung Smart TV (.wgt)

1. Install [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)
2. Open `client/tv/samsung` as a TV Web Application project
3. Run `npm run build:tv && npm run tv:sync`
4. In Tizen Studio: **Build Web App** → **Sign** → **Package**
5. Output: `skillhour-tv.wgt` (install via Samsung Seller Office or USB debug on TV)

```bash
cd client/tv/samsung
tizen build-web
tizen package -t wgt -s <your-certificate-profile>
```

## LG webOS (.ipk)

1. Install [webOS TV SDK](https://webostv.developer.lg.com/) or `ares-cli`
2. Run `npm run build:tv && npm run tv:sync`
3. Package:

```bash
cd client/tv/lg
ares-package .
```

4. Install on TV (developer mode):

```bash
ares-install --device <tv-name> com.viswamedutech.skillhour.tv_1.0.0_all.ipk
```

## Remote control

- **↑ ↓ ← →** — move focus
- **OK / Enter** — select
- **Back** — previous screen (Tizen key 10009, webOS Back, Escape)

## Android TV

See `mobile/tv/README.md` — same OTT experience via React Native APK, not WGT/IPK.

## Can I copy IPK / WGT to a pendrive and run on TV?

**No — not like opening a video or APK on a phone.**

| What people expect | What actually happens |
|--------------------|------------------------|
| Plug USB → app runs | TVs do **not** run `.ipk` / `.wgt` from the file browser |
| Works offline forever | App must be **installed** first; login + OTT need **Wi‑Fi** to your server |

**Correct flow:**

1. **Install once** (developer mode on the TV):
   - **LG:** PC + `ares-install` over network, or LG dev USB workflow
   - **Samsung:** Sign WGT in Tizen Studio → `tizen install` over network (unsigned WGT will not install)
2. App icon appears on the TV home screen (like Netflix).
3. TV uses **internet** → the HTTPS API from `VITE_API_URL_PROD` (baked into the TV build; plain HTTP is refused — HUI-020).

Pendrive is only useful to **transfer the installer file** to a laptop that installs to the TV — not to run the app directly from USB.
