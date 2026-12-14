# Casting plan — audit rows C-01, C-02, C-03, S-01, S-02, S-03

Status: **plan only, waiting for approval.** No casting code has been changed.
Written 11 Dec 2026 against branch `v2-testing` (commit `04e3ac5`).

## 1. What the company asked for (11 Dec 2026)

- Casting must work on **all TV brands** — see the A–Z list in [TV_BRAND_SUPPORT.md](TV_BRAND_SUPPORT.md).
- There is no SkillHour website. The product is the **Windows app (EXE)** and **mobile**. Both must cast.
- Audio stops when the app is closed (V-S02). This plan does not change audio.

The route per TV for **phone** casting is decided (tracker S-01). For the **Windows app** it is not agreed yet — see §5 question 3:

| TV | Route |
|---|---|
| Android TV / Google TV / Chromecast built in | Google Cast from the phone (and, after S-03, from Windows) |
| Apple TV / AirPlay TVs | AirPlay from iPhone |
| Samsung (Tizen), LG (webOS) | the SkillHour TV app (`client/tv/samsung`, `client/tv/lg`) |
| Any other or non-smart TV | a Chromecast / Google TV stick |

Screen mirroring (Miracast, Smart View) is **not** a route: the player blocks screen capture, so a mirrored
screen shows black.

## 2. What exists today

| Surface | Casting today |
|---|---|
| Android app | Google Cast (`react-native-google-cast`): permission → picker → `loadMedia` of the stream URL. Downloaded videos are cast through a small web server on the phone (`ott-offline-cast.ts`). |
| iPhone app | AirPlay button (`expo-video`) + the same Google Cast control. |
| Windows app (Electron 33) | **None.** Electron does not include Chrome's Cast menu, and the web player has no sender. |
| Samsung / LG TV app | Plays OTT itself (Phase 2 D-pad work done). |

## 3. The work, in order

Mobile rows first: they fix the casting people can already use. Windows (S-03) is new build work, so it comes
last and starts with a one-day spike.

### C-01 — iPhone: first Cast tap does nothing (P1)
- **Cause:** a full-size custom button sits over the native `CastButton` and calls `showCastDialog()` itself.
  On iOS 14+ the first Cast use must be a tap on the native button (it triggers the Local Network
  permission). Until then the programmatic call fails silently. The iOS config is already right
  (`app.config.ts:48-54`: `NSLocalNetworkUsageDescription`, `NSBonjourServices` with `_googlecast._tcp` and
  `_CC1AD845._googlecast._tcp`), so only the button changes.
- **Change:** on iOS, render the native `CastButton` with no overlay, so the tap reaches it. Android keeps
  the overlay (it asks for Nearby-devices permission first). File: `mobile/src/components/ott/OttCastButton.tsx`.
- **Size:** ½ day. **Proof:** [DEVICE] fresh install on an iPhone — allow, deny, re-enable the permission; the
  TV list opens and plays.

### C-02 — Casting a downloaded video stops when you leave the player (P1)
- **Cause:** the phone's file server is stopped when the player screen closes
  (`OttOfflineVideoPlayer.tsx`, cleanup calls `stopOfflineCastServer()`), even while the TV is still playing
  from it.
- **Change:** the server belongs to the Cast session, not to the screen. Leaving the screen keeps it running
  while a session plays our file. It stops when the session ends (subscribe to the session manager's
  session-ended event in `ott-offline-cast.ts`), when the session switches to other media, or when another
  file replaces it.
- **Limit:** the server runs inside the app. If SkillHour is closed, or iOS suspends it (app in background,
  phone locked), the TV stops. That matches V-S02 ("once the app is closed it's done") and will be shown as a
  hint: "Keep SkillHour open while casting a download."
- **Size:** 1 day. **Proof:** [DEVICE] cast a download, go back to the library, TV keeps playing; disconnect →
  server stops.

### C-03 — Cast failure leaves a black TV with no message (P2)
- **Cause:** `OttCastMediaLoader.tsx` swallows the error when there is no fallback URL (the alert only shows
  `if (lastError && nextFallback)`), and it never reads the TV's own error status.
- **Change:** always show "Couldn't play on the TV" with a short reason code (load failed / TV reported an
  error / link expired) and a **Retry** button. Also listen for the TV's media status and show the same message
  when it reports an error.
- **Size:** ½ day. **Proof:** [DEVICE] unreachable URL, expired link, unsupported file → message + Retry works.

### S-02 — Retry after 4 hours reuses an expired link (P2)
- **Cause:** stream links are signed for 4 hours (`bunnyOttService.js:244`). Retry and reconnect reuse the
  first link. No client reads `expiresAt`.
- **Found:** the stream *request* checks the view limit (`ottStreamService.js` → `assertViewLimitNotReached`)
  and *start* counts the view (`confirmStreamStarted`, `$inc views`). Re-using the request to refresh would
  refuse a student who is on their last allowed view partway through watching.
- **Change:** a small `stream/refresh` endpoint per role. It re-signs the link only when this user already has
  a started view of this video within the last few hours, and it neither counts nor checks a new view. The
  client calls it before a Cast load or Retry when the link expires within 10 minutes (read the `expires=`
  parameter, or `expiresAt`).
- **Size:** 1 day (endpoint + client). **Proof:** [LOCAL] backend test: refresh works for a started view on
  the last allowed view, and is refused with no started view; [STAGING] short-lived test token → expire →
  reconnect plays.

### S-01 — brands that don't support Google Cast (P2)
- The route is decided (table above). **Change:** the Cast help text names the routes ("Samsung / LG: use the
  SkillHour TV app"), and the unused `openSystemCastSettings()` helper is deleted.
- **Size:** ¼ day. **Proof:** [LOCAL] text + code review.

### S-03 — Casting from the Windows app (new build)
- **Approach:** a Google Cast sender in the Electron main process. It finds TVs on the network (mDNS
  `_googlecast._tcp`), opens the Cast connection (TLS, port 8009), starts Google's Default Media Receiver and
  loads the same signed HTTPS stream URL that mobile casts.
  - The renderer talks to it over IPC: list TVs, start, pause/play/stop, status events.
  - The web player shows a Cast button only inside the Windows app. Files: `viswam-desktop/electron/main.cjs`,
    `preload.cjs`, `client/src/components/ott/OttStreamPlayerModal.tsx`, plus a new `cast-sender.cjs`.
- **Found:** the Windows player plays Bunny's **iframe embed** (`OttStreamPlayerModal.tsx:88`), which a TV
  cannot load. The same stream response also carries `hlsUrl` / `nativePlaybackUrl`
  (`bunnyOttService.js`), so the sender uses those, like mobile does. Both are empty if the Bunny stream CDN
  host isn't configured, and then mobile casting fails too. **The spike's first test:** a signed Bunny HLS
  URL plays on the Default Media Receiver (CORS on the playlist, no hotlink/referrer block). That test also
  covers the "black TV" risk in C-03.
- **Covers:** every TV in the Google Cast route (Android/Google TV, Chromecast, sticks). It does **not**
  reach Samsung or LG TVs without Cast — see §5 question 3.
- **Not in the first version:** casting a *downloaded* video from Windows. That needs a file server on the PC
  and a Windows Firewall prompt. Say if it's required.
- **Dependency decision (needs your approval, AGENTS.md rule 8):** either
  - **(a)** one or two small npm packages for mDNS + the Cast protocol (candidates: `castv2-client` / its
    TypeScript fork `@cast-web/client`, `nodecastor`). These are old, single-maintainer projects, and npm has
    had supply-chain attacks, so each would be vetted first: last publish, maintainers, install scripts,
    `npm audit`, exact version pin. Or
  - **(b)** our own minimal sender (~300 lines: Node `tls` + `dgram`, the Cast message framing), with no new
    dependency.
  - **Recommendation:** spike (a) for one day on a real Chromecast. If no package passes vetting, build (b).
- **Size:** spike 1 day, build 3–4 days, device test 1 day.
- **Built (local, 11 Dec 2026, after the user allowed one package):**
  - **Package:** `multicast-dns` **7.2.5**, pinned exactly in `dependencies` (finds TVs only). Vetted: maintainers
    mafintosh + watson, last publish Apr 2026; it pulls `thunky` 1.1.0, `dns-packet` 5.6.1 and
    `@leichtgewicht/ip-codec` 2.0.5. None has an install script (`ip-codec`'s `prepare` runs only for git
    installs). `npm audit --omit=dev`: nothing from these four. It reports 3 older issues in `express`'s own
    dependencies (`body-parser`, `proxy-addr`, `qs`), which the app already had. Those are outside the PDF, so
    they are report-only.
  - **No Cast library:** `castv2-client`/`castv2` (last code 2017–2019, `protobufjs` 6) and the others were
    rejected. The Cast messages are written by hand in `viswam-desktop/electron/cast-protocol.cjs` (~130 lines:
    the 7-field CastMessage plus a 4-byte length frame; Cast caps messages at 64 KB).
  - **Sender:** `viswam-desktop/electron/cast-sender.cjs` does three things.
    - **Finds TVs:** an mDNS scan for 5 s (`_googlecast._tcp`) on every IPv4 adapter at once, because WSL,
      Hyper-V and VPN adapters can otherwise hide the TV. It asks again for missing SRV/TXT/A records and shows the
      TV's own name.
    - **Plays:** it opens TLS to port 8009, launches the Default Media Receiver (`CC1AD845`) and LOADs the
      signed URL. It answers the TV's PING, sends its own every 5 s, and supports pause, play and stop.
    - **Loads like mobile:** it tries BUFFERED first, then LIVE for HLS, then the HLS fallback (30 s per try). The
      TV's own error broadcast for a rejected first URL is ignored, so a working fallback shows no error.
  - **IPC (`preload.cjs` → `viswamDesktop.cast`):** the page can only pick a TV *id* from the app's own scan
    list (never a host or port), and only `https:` media is accepted. Closing the app stops the TV session.
  - **Player:** `DesktopCastControl.tsx` adds a Cast button to the player header (`OttStreamPlayerModal`, the
    student, teacher and school-admin stream players).
    - **Policy (same as mobile):** shown only in the Windows app, and only when the school has not turned on
      screen protection. Super-admin previews don't cast.
    - **Flow:** "Choose a TV", then "Playing on <TV>" with Pause/Play and Stop casting. Closing the player
      stops the TV.
    - **Views:** the view is counted once the TV accepts the video, and the PC player pauses.
    - **Errors:** the same codes as mobile (`LOAD_FAILED`, `TV_ERROR` once per load, `LINK_EXPIRED`), plus
      `NO_DEVICES` (same Wi‑Fi / Windows Firewall), `DISCOVERY_FAILED` and `CONNECT_FAILED`, each with Retry.
    - **Link expiry:** a link that expires within 10 min is renewed through `/stream/refresh` (S-02) first.
  - **Not in this version** (§5 questions 3–4 still open): casting downloaded videos from Windows, and
    Samsung/LG TVs without Google Cast.
- **Proof:** [DEVICE] Windows PC + Chromecast/Google TV on the same Wi-Fi: find, play, pause, stop, link
  expiry; plus a clear message when no TV is found (Wi-Fi, firewall).

### FT-01 — Amazon Fire TV Stick (added at the user's request, 11 Dec 2026)
- **Fact:** Fire TV has no Google Cast, so neither the phone nor the Windows app can cast to it. The route is
  the **SkillHour Android TV app installed on the stick** (the user logs in on the TV), the same way Samsung
  and LG use their TV apps.
- **Found in the code:**
  - The mobile app already ships as an Android TV app (`AndroidManifest.xml`: leanback feature,
    `LEANBACK_LAUNCHER`). Fire OS 7 and 8 are built on Android 9 and 11, so the same APK can run.
  - The Cast library turns Cast off on TV devices and on devices without Google Play Services
    (`RNGCCastContext.java:232`), so it should not crash on Fire TV.
  - Push notifications use Google's service. On Fire TV the token request fails safely (caught in
    `push-notifications.ts`), but notifications won't arrive there; Amazon uses its own service (ADM).
  - The Cast button and Cast discovery are now turned off on any TV build (`Platform.isTV` in
    `ott-display-policy.ts`), so the TV app never touches Google Cast on Fire TV.
  - The TV remote handler (`mobile/tv/useAndroidTvRemote.ts`) already maps the standard Android keys a Fire TV
    remote sends: arrows, OK, Back, Play/Pause, rewind, fast-forward.
- **Work:** little code. A Fire TV build check on a real stick, then distribution. For a pilot, sideload with the Downloader app or adb. For
  everyone, the company submits the app to the **Amazon Appstore** (developer account, listing, Fire TV
  review).
- **Not proposed now:** phone → Fire TV "cast" through Amazon's Matter Casting SDK. It needs SDK work in both
  the phone app and the Fire TV app.
- **Size:** ~1 day (build check + fixes found on the device) + Amazon review time. **Proof:** [DEVICE] a Fire TV Stick: install, log in, browse,
  play a stream, play a download, remote keys.
- Until the Fire TV app is published, the Cast help text names only Samsung and LG.

## 4. Totals and what can be proven here

| Part | Estimate | Provable in this workspace |
|---|---|---|
| Mobile (C-01, C-02, C-03, S-02, S-01) | ~3½ days | Typecheck and unit tests only, after `npm ci` in `mobile/`. Real casting needs a phone + Chromecast/Google TV (+ iPhone for C-01). |
| Fire TV (FT-01) | ~1 day + Amazon review | Nothing on the TV itself; needs a Fire TV Stick. |
| Windows (S-03) | ~5–6 days | Unit tests of the sender's message framing; IPC wiring. Real casting needs a Windows PC + Cast TV. |

Nothing here can be marked Done from local work. Each row ends as "Fixed (local) — needs device QA"
until someone tests it on real devices.

## 4a. Mobile casting — what was checked here, and the device test still needed (11 Dec 2026)

**Checked on this machine:**
- S-02 server rule, live against the QA database with throw-away rows (all deleted, 0 left): refresh refused
  before any view; first request returns a signed link; second request refused at 1 of 1 views; refresh still
  works after that; refresh did not add a view (`totalViews` stayed 1); refresh refused 9 h after the view
  started. Bunny keys were fake and the CDN name was given, so no request left the machine.
- Unit tests: backend refresh rule (2), mobile link-expiry helper (2). Mobile typecheck: see the tracker.
- Routes answer: `POST /api/student/ott/stream/refresh` → 401 without login; teacher and admin refresh → 403 for
  the QA school (streaming is off there), the same answer as their normal stream request.

**Cannot be checked without hardware** — needs a dev build (`npx expo run:android` / `run:ios`), a phone, and a
Chromecast or Google TV on the same Wi‑Fi. Run each and note pass/fail in the tracker:

| # | Row | Device | Steps | Expected |
|---|-----|--------|-------|----------|
| 1 | C-01 | iPhone (fresh install) | Open a stream, tap Cast once | iOS Local Network prompt appears; after Allow, the TV list opens on the first tap |
| 2 | C-01 | Android phone | Tap Cast | Nearby-devices permission (Android 13+), then the TV list |
| 3 | C-02 | Android + iPhone | Cast a downloaded video, then go back to the Downloads list | TV keeps playing |
| 4 | C-02 | same | Stop casting from the Cast menu | Phone stops serving the file (TV can't resume it) |
| 5 | C-02 | same | While casting a download, cast a different stream video | First file server stops; the new video plays |
| 6 | C-02 | same | Close SkillHour completely while casting a download | TV playback ends (V-S02: closing the app ends it) |
| 7 | C-03 | any | Put the TV on another Wi‑Fi (or block the CDN) and cast | "Couldn't play on the TV" with a code and Retry; Retry tries again |
| 8 | C-03 | any | Cast a video the TV can't decode | Same message with `TV_ERROR`, shown once |
| 9 | S-02 | any | Start a stream, wait > 4 h (or test on staging with a short link lifetime), then cast | Video plays on the TV (link renewed); views count unchanged |
| 10 | S-01 | any | Open the Cast help | Text names Samsung/LG → SkillHour TV app and Chromecast/Google TV stick |
| 11 | FT-01 | Fire TV Stick | Sideload the Android TV build, log in, play a stream and a download, use the remote | Works; no Cast button (hidden on all TV builds by `isOttCastingAllowed`) and no crash |
| 12 | S-03 | Windows PC + Chromecast/Google TV, same Wi‑Fi | Open a stream in the Windows app, click Cast | Windows Firewall asks once (allow on private networks); the TV appears by its own name |
| 13 | S-03 | same | Pick the TV | Video plays on the TV; PC player pauses; "Playing on <TV>"; one view counted |
| 14 | S-03 | same | Pause, Play, then Stop casting; also close the player while casting | TV follows; Stop or closing the player ends the TV session |
| 15 | S-03 | same | Close the Windows app while casting | TV playback ends |
| 16 | S-03 | PC on a different Wi‑Fi (or firewall denied) | Click Cast | "No TV found" with the Wi‑Fi/firewall hint and Retry |
| 17 | S-03 | same as 12 | Keep a stream open > 4 h (or staging short link), then Cast | Link renewed; plays; view count unchanged |
| 18 | S-03 | same as 12 | Cast a video the TV can't decode | `TV_ERROR` shown once; Retry or Close ends the TV session |

**Before rows 12–18 (Windows):**
1. **Build from this commit with the bundled web client:** `npm run dist`, or `npm start` / `start:local` for a
   quick run. Remote mode loads the live site, which has no Cast button yet.
2. **Check the package:** on Windows, run `npm run pack` and confirm `multicast-dns` is inside
   `release/win-unpacked/resources/app/node_modules`. Electron wasn't installed here, so packaging wasn't checked.
3. **Test school:** streaming on, **screen protection off** (otherwise the Cast button is hidden, as on mobile),
   and real Bunny videos with real keys. The QA database has no videos and uses fake Bunny keys.
4. **Network:** the scan runs on every network adapter, so WSL, Hyper-V and VPN adapters shouldn't hide the TV.
   If row 16 fails on a PC that is on the right Wi‑Fi, note the PC's adapters in the tracker.

## 5. Decisions needed before building

1. Approve this order: mobile rows first, then the S-03 spike, then the S-03 build.
2. ~~S-03 dependency~~ **Answered 11 Dec 2026:** one vetted package allowed (`multicast-dns`, see S-03 "Built").
3. **For the company:** from the Windows app, is "use the SkillHour TV app" acceptable for Samsung and LG TVs
   without Google Cast? These are the most common brands. If they expect a Cast button to reach them, that
   means adding DLNA/UPnP (most of those TVs support it), estimated +3–4 days, and it does not reach every
   model.
4. Must Windows also cast **downloaded** videos, or are streams enough for now?
5. Who can test on devices (Android phone, iPhone, Windows PC, a Chromecast or Google TV), and when?
