# Casting to every TV brand — research and recommendation (11 Dec 2026)

**Question (user, 11 Dec 2026):** how do we make casting from the SkillHour apps (mobile + Windows) work on
*all* TVs? Builds on [TV_BRAND_SUPPORT.md](TV_BRAND_SUPPORT.md) and [CASTING_PLAN.md](CASTING_PLAN.md).
Nothing here is built yet. It is a proposal for the company to approve.

## 1. The big change since the plan was written

**Samsung and LG TVs now have Google Cast built in.** Our Cast code (mobile, and Windows S-03) therefore reaches
them with no extra work.

- **Samsung:** 2026 models ship with Google Cast. Some 2023–2025 models get it through a free Tizen update that
  started rolling out in April 2026 (around Tizen 2115). Reports disagree on exactly which older years are
  included. [FlatpanelsHD](https://www.flatpanelshd.com/news.php?subaction=showfull&id=1775194419),
  [9to5Google](https://9to5google.com/2026/04/02/google-cast-support-rolling-out-to-samsung-tvs-and-not-just-the-newest-ones/),
  [Android Authority](https://www.androidauthority.com/old-samsung-tv-getting-google-cast-3654364/)
- **LG:** webOS 24 (2024 models) has Google Cast. Some 2022–2023 OLEDs got it through webOS Re:New updates.
  [9to5Google](https://9to5google.com/2024/01/08/lg-chromecast-google-home-tv-support/),
  [9to5Google (2023 models)](https://9to5google.com/2024/10/14/lg-2023-tvs-google-cast-update/)

Together with every Android TV / Google TV brand (Sony, TCL, Xiaomi, OnePlus, Vu, Sanyo, Acer…) and Chromecast
sticks, **Google Cast now covers most TVs sold in India in the last few years.** Device test still needed: that
Google's Default Media Receiver plays our signed Bunny link on a Samsung and an LG Cast TV, not only on Android TV.

## 2. Every route, compared

| Route | Reaches | From | Status | Verdict |
|---|---|---|---|---|
| **Google Cast** | Android/Google TV (all brands), Chromecast/Google TV sticks, **Samsung 2023+ (with update)**, **LG 2024+** (some 2022–23) | Android, iPhone, Windows | **Built** (C-01…S-03) | Main route |
| **AirPlay** | Apple TV; Samsung, LG, Sony, Vizio, Roku TVs with AirPlay 2 (most 2018+ models); some newer Hisense VIDAA | iPhone only | Code exists, untested | Keep |
| **"Send to my TV" (new, ours)** | Any TV running the SkillHour TV app: Android TV, **Fire TV**, Samsung Tizen, LG webOS — **any model year**, even on a different Wi‑Fi | Android, iPhone, Windows | Not built | **Recommended next** |
| DLNA / UPnP | Many older smart TVs, VIDAA | Android, Windows (no maintained React Native library) | Not built | Not now: HLS playlists don't play reliably over DLNA; MP4 behaviour varies by model ([VideoLAN](https://forum.videolan.org/viewtopic.php?p=541267), [Jellyfin](https://forum.jellyfin.org/t-getting-dlna-to-work-with-hisense-tv)) |
| Matter Casting | Fire TV (Fire OS 7+), Echo Show | Android, iPhone | Not built | Later: SDK must be built from source and the Fire TV app must implement it; apps are adding it one by one ([Amazon](https://developer.amazon.com/docs/fire-tv/overview-of-matter-casting.html)) |
| Samsung Smart View SDK / LG Connect SDK | Older Samsung / LG | phone | Not built | No: Samsung now has Google Cast; Connect SDK looks abandoned ([Samsung](https://developer.samsung.com/smarttv/develop/extension-libraries/smart-view-sdk/introduction.html), [Connect SDK](https://connectsdk.com/en/latest/apis-and/and-webostvservice.html)) |
| Screen mirroring (Miracast, Smart View, Anyview) | Almost all | phone | — | No: protected videos block capture, so the TV shows black |
| **Stick** (Google TV Streamer / Chromecast) | Any TV with HDMI, incl. VIDAA, Coolita, Saphi, non-smart | — | Works today | Fallback |

## 3. Recommendation: "Send to my TV" (pairing, like YouTube's "Link with TV code")

YouTube handles TVs that don't speak a common cast protocol the same way. The TV app shows a code, the phone
links to it once, and afterwards the phone tells the server what to play while the TV app fetches and plays it
([YouTube help](https://support.google.com/youtube/answer/7640706)). For SkillHour:

1. **Link once.** The TV app (signed in as the student or teacher) shows "Link a phone or PC: code 482 913". On
   the phone or Windows app: Cast → **My SkillHour TVs** → enter the code. The server stores the link for that
   account (unlink from settings).
2. **Send.** In the player, the Cast list shows Google Cast / AirPlay TVs **and** "My SkillHour TVs". Choosing
   one sends `{contentId}` to the server, not a video link.
3. **Play.** The TV app, waiting on a "Ready" screen, asks the server every ~3 s and receives the request. It
   then calls the normal stream request **with its own login**, so the view limit, view counting, school
   restrictions and screen protection all work exactly as today.
4. **Control.** Pause/play/stop from the phone or PC travel the same way, and the TV reports its state back.

**Why this route:**
- **Wide reach:** it covers the brands Cast misses (Fire TV, older Samsung/LG) and needs no shared Wi‑Fi, no
  firewall and no LAN protocol.
- **No link leaves the server:** the signed Bunny link is never sent to another device, unlike Cast and AirPlay.
- **No new package:** asking the server every few seconds works on Tizen, webOS and Android with the existing
  backend (it has no WebSocket server today).

**What it needs:**
- **Backend:** pairing codes (short-lived, single use, rate-limited), linked-TV list, a send-command queue and
  state. About 2 days.
- **TV apps:** a "Link a phone" screen plus the "Ready" waiting screen in the shared web TV app (`client/src/tv`,
  used by Samsung and LG) and in the Android TV / Fire TV build. About 2–3 days.
- **Senders:** "My SkillHour TVs" in the mobile and Windows Cast lists. About 2 days.
- **Device test:** 1–2 days.
- **Total:** about 1.5 weeks, plus publishing the TV apps in each store (Samsung Seller Office, LG Content Store,
  Amazon Appstore, Google Play for Android TV).

**What still needs a stick after this:** VIDAA (Hisense/Toshiba), Coolita (Coocaa), Saphi (Philips) and non-smart
TVs. These have no Google Cast and no SkillHour app. AirPlay from iPhone may work on newer VIDAA models.

## 4. Decisions for the company

1. Approve "Send to my TV" as the next casting build (about 1.5 weeks + store publishing)?
2. Is "use a stick" acceptable for VIDAA, Coolita, Saphi and non-smart TVs? A native app per platform is the only
   other way.
3. CASTING_PLAN §5 Q3 is mostly answered by §1: Samsung/LG with the Google Cast update cast from Windows
   already. Older Samsung/LG would use "Send to my TV".
4. Different networks (§6): build Method A (the same "Send to my TV")? Add the "Mirror screen" choice (B1) for
   schools with screen protection off?

## 5. Before the device tests: your own Bunny test account

The company's Bunny account is off-limits. For testing, create your own account and put **its** values in
`backend/.env` only (never in git, never in docs):

| `backend/.env` | Where in Bunny |
|---|---|
| `BUNNY_STREAM_LIBRARY_ID` | Stream → your video library → API (library ID) |
| `BUNNY_STREAM_API_KEY` | same page → API key (the library's key, not the account key) |
| `BUNNY_STREAM_CDN_HOSTNAME` | same page → CDN hostname (`vz-….b-cdn.net`) |
| `BUNNY_STREAM_TOKEN_SECRET` | library → Security → turn on **token authentication**, copy the key |
| `BUNNY_CDN_HOSTNAME` | only for *downloads* (a pull zone); not needed for the cast test |

Library settings that matter for casting (names as Bunny's dashboard shows them; they may change):
- **MP4 fallback: on** (Encoding). The TV is sent `play_720p.mp4` first, and the HLS playlist only if that fails.
- **Allowed domains / referrer limits: empty for the test.** A TV sends no referrer, so a referrer limit shows as
  a black TV (`TV_ERROR`).
- **Block direct URL file access: off.** Casting *is* direct URL access.
- Upload 1–2 short test videos, then in SkillHour use OTT Studio to link them (`streamVideoId`).
- **Test school:** streaming on (`ottRestrictions.mode: stream`) and screen protection **off**.
- Delete the test account or rotate its keys when testing ends.

The test order is in CASTING_PLAN §4a. A quick check with no SkillHour data at all:
`node scripts/cast-smoke-test.cjs` in `viswam-desktop`, run with Windows Node.

## 6. Phone and TV on different networks

Device test, 11 Dec: Cast finds the TV only when the phone and TV share a Wi‑Fi. That is how Google Cast and
AirPlay work: the phone finds the TV by asking the local network (mDNS), and a router never lets a device on
mobile data or another Wi‑Fi see it. No app setting can change that. Two other ways exist.

**Method A — through our server (cloud relay, like YouTube's TV code).** This is "Send to my TV" (§3). Phone and
TV each talk to the SkillHour server over the internet, so any network works: mobile data, another Wi‑Fi, another
city. The TV must run the SkillHour TV app and have its own internet. **Recommended**; it is the only way to cast
across networks without changing the TV's Wi‑Fi.

**Method B — phone straight to TV (screen mirroring / Wi‑Fi Direct).**
- **B1, the phone's own mirroring** (Android Cast / Smart View / Miracast, iPhone AirPlay mirroring from Control
  Center). The phone copies its whole screen to the TV, with no router.
  - It already works with SkillHour **when the school's screen protection is off**: the app sets FLAG_SECURE only
    when protection is on (`mobile/src/lib/ott-display-policy.ts`). With protection on the TV shows black, the
    same as Netflix or Prime Video.
  - An app cannot start mirroring itself. Android has no public API for it: the Wi‑Fi Display calls are hidden
    and need a system permission (`CONFIGURE_WIFI_DISPLAY`), and Android dropped built-in Miracast in 6.0. An app
    can only open the system screen (`Settings.ACTION_CAST_SETTINGS`); the user then picks the TV. iPhone apps
    cannot start AirPlay mirroring either.
  - Today the Cast button deliberately never opens that screen (`OttCastButton.tsx:160`, "Chromecast dialog only").
    **Proposal:** a separate "Mirror screen" choice, shown only when protection is off, that opens the system
    screen. About half a day; it reverses a deliberate choice, so it needs the company's OK.
  - Cost: the phone streams the video itself, so battery and data use are high and the phone must stay in the
    app.
- **B2, our own Wi‑Fi Direct link** (phone sends the video file to the SkillHour TV app). Only Android TV has a
  Wi‑Fi Direct API; Samsung and LG web apps do not. Weeks of work, and it would hand the decrypted video to another
  device. **Not recommended.**

**No-code workaround (works today with Google Cast):** turn on the phone's hotspot and connect the TV to it, so
both share one network. It uses mobile data. Put this in the user help text. Device check: does casting from the
phone that hosts the hotspot find the Sanyo?

| | Same Wi‑Fi (Google Cast, built) | Different networks: Method A (via server) | Different networks: Method B1 (mirroring) |
|---|---|---|---|
| Path | Phone → router → TV | Phone → SkillHour server → TV app | Phone → TV directly |
| Setup | Automatic | Enter the TV code once | User picks the TV in the phone's settings |
| Who downloads the video | TV | TV | Phone (high battery and data use) |
| Screen protection on | Cast hidden | Works (TV app plays with its own login) | Black screen |
| Needs | Cast-enabled TV | SkillHour TV app on the TV | TV with Miracast / AirPlay |
| Status | Built | Not built (~1.5 weeks + store publishing) | Works today when protection is off; button ~0.5 day |

## Sources
- Samsung Google Cast: [FlatpanelsHD](https://www.flatpanelshd.com/news.php?subaction=showfull&id=1775194419), [9to5Google](https://9to5google.com/2026/04/02/google-cast-support-rolling-out-to-samsung-tvs-and-not-just-the-newest-ones/), [Android Authority](https://www.androidauthority.com/old-samsung-tv-getting-google-cast-3654364/), [Android Headlines](https://www.androidheadlines.com/2026/04/samsung-smart-tv-google-cast-support-official-2026.html)
- LG Google Cast: [9to5Google 2024](https://9to5google.com/2024/01/08/lg-chromecast-google-home-tv-support/), [9to5Google 2023 models](https://9to5google.com/2024/10/14/lg-2023-tvs-google-cast-update/), [Android Police](https://www.androidpolice.com/lg-2023-tvs-google-cast/)
- Samsung Smart View SDK: [introduction](https://developer.samsung.com/smarttv/develop/extension-libraries/smart-view-sdk/introduction.html), [receiver apps](https://developer.samsung.com/smarttv/develop/extension-libraries/smart-view-sdk/receiver-apps.html)
- LG / Connect SDK: [Connect SDK docs](https://connectsdk.com/en/latest/apis-and/and-webostvservice.html), [LG NetCast FAQ](https://webostv.developer.lge.com/more/netcast/netcast-faq)
- Matter Casting: [Amazon overview](https://developer.amazon.com/docs/fire-tv/overview-of-matter-casting.html), [Matter Casting APIs](https://project-chip.github.io/connectedhomeip-doc/examples/tv-casting-app/APIs.html)
- DLNA and HLS: [VideoLAN forum](https://forum.videolan.org/viewtopic.php?p=541267), [Jellyfin forum](https://forum.jellyfin.org/t-getting-dlna-to-work-with-hisense-tv), [Samsung adaptive streaming](https://developer.samsung.com/tv/develop/guides/multimedia/adaptive-streaming)
- AirPlay 2 TVs: [MacRumors list](https://www.macrumors.com/2019/01/08/airplay-2-smart-tvs-list-samsung-lg-sony-more), [iGeeksBlog 2026](https://www.igeeksblog.com/airplay-2-supported-tvs/)
- VIDAA: [Hisense](https://www.hisense.com/global/newsdetail/1706.html), [AirDroid guide](https://airdroid.com/screen-mirror/hisense-tv-screen-mirroring)
- YouTube TV linking: [YouTube help](https://support.google.com/youtube/answer/7640706), [YouTube help (TV code)](https://support.google.com/youtube/answer/6035697)
- React Native DLNA: [react-native-dlna](https://npmjs.com/package/react-native-dlna)
- Android cast settings screen: [Settings.ACTION_CAST_SETTINGS](https://developer.android.com/reference/android/provider/Settings)
- Miracast on Android: [Wikipedia](https://en.wikipedia.org/wiki/Miracast)
