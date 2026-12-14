# Casting gap plan: SkillHour vs YouTube (14 Dec 2026)

Status: **G3 (desktop) and G5 built 14 Dec; G7 dropped (see below); rest awaiting approval.**
Source: `docs/YouTube_Casting_Research_2026-12-13.pdf` (Google Cast sender checklist and media messages) compared with the
SkillHour code on `v2-testing` (`a057393`).
Out of scope by user decision (14 Dec): **"Link with TV code"** (pairing through a cloud server). Not planned.

## 1. What SkillHour already matches

| YouTube behaviour | Windows app | Phone |
|---|---|---|
| Find TVs on the same Wi-Fi (mDNS) | yes | yes (Google Cast SDK) |
| TV streams the video itself (signed Bunny link, renewed when near expiry) | yes | yes |
| TV starts where you were (we start 5 s earlier) | yes, verified on TV 13 Dec | coded, device test today |
| Local player pauses, "Playing on <TV>" cover | yes | coded |
| Play/pause/seek/10 s drive the TV; time and bar follow the TV, incl. TV-remote changes | yes | coded |
| Stop casting → continue on the device from the TV's spot | yes | coded |
| Errors with a code and Retry | yes | yes |
| Remember a TV when the Wi-Fi search fails | yes (13 Dec) | no — the Cast SDK has no direct-connect |
| Full-screen remote ("expanded controller") | our player is the controller | native one turned on (`expandedController: true`) |

## 2. Gaps, in recommended order

| # | Gap | Where | What we would build | Size | Needs |
|---|---|---|---|---|---|
| **G1** | **Casting stops / control is lost when you leave the video screen.** YouTube keeps playing and shows a small bar on every screen. | Windows: closing the player sends STOP (`DesktopCastControl.tsx:132`). Phone: the TV keeps playing (native session), but the only controls live inside the player. | A slim **"Playing on Android TV — <title> ⏸ ■"** bar at the bottom of every screen while a session is on; tap opens the player again in cast mode. Closing the player no longer stops the TV; **closing the app still does** (main.cjs:829, ott-offline-cast). | M (desktop: move the TV session state out of the player into a small app-wide store; phone: same with `useCastSession`/`useMediaStatus` at the app root) | **Your decision on rule V-S02** ("playback ends when the app/player closes"): may the TV keep playing while the student is elsewhere *in the app*? |
| **G2** | **No reconnect when the app reopens** while the TV is still playing. | Windows | On start, ask remembered TVs for their running media session (receiver `GET_STATUS`, join the existing session instead of launching a new one) and show the G1 bar. | M | G1 first |
| | | Phone | The Cast SDK already resumes the session; mount the TV bridge at the app root (part of G1) so the bar comes back. | S | G1 |
| **G3** | **No TV volume control in the app.** | Windows | Volume slider in the Cast panel → receiver `SET_VOLUME` (5 % steps); follows changes from the TV remote. | S | — |
| | | Phone | Hardware volume keys should already set TV volume through the Cast SDK — **verify on the vivo**; add nothing unless it fails. | test only | — |
| **G4** | **Lock-screen and notification controls** (Android). | Phone | The Cast SDK provides these by default — **verify on the vivo** (lock the phone while casting). Build only if missing. | test only | — |
| **G5** | **The TV shows no picture or lesson details** while loading or paused. | Windows: title only (`cast-sender.cjs:297`). Phone: the players never pass `posterUrl` to the Cast button. | Send the video's thumbnail and subject/class line with the LOAD (`metadata.images`, `subtitle`). | S | — |
| **G6** | **Subtitles do not reach the TV.** The phone player has subtitles; the TV gets none. | both | Add the WebVTT subtitle as a text track in LOAD and a CC on/off button that switches it on the TV (`EDIT_TRACKS_INFO`). | M | The subtitle file must be served with CORS for the TV (backend/Bunny check) |
| **G7** | **Several devices on one TV** (teacher + student): every "Stop casting" stops it for everyone. | both | When another device is also connected, show **Disconnect** (leave) instead of **Stop casting**. | S | low priority |
| **G8** | **Play the next lesson on the TV** (queue / autoplay). | both | "Up next" countdown on the TV for the next video in the learning path. | L | Not recommended now: lessons are watched one at a time |

Not planned: "Link with TV code" (user decision), our own TV receiver app / Cast Connect (large; only needed for login or protection on the TV itself), phone direct-connect to remembered TVs (not possible with the Cast SDK).

## 3. Proposed batches

1. **Device checks first (no code):** phone sync test (NEW-CAST-01), G3-phone volume keys, G4 lock screen/notification. Needs the phone and TV on the same Wi-Fi.
2. **Quick wins:** G5 picture/details on TV, G3 desktop volume slider, G7 Disconnect vs Stop.
3. **After the V-S02 decision:** G1 mini bar (both apps), then G2 reconnect.
4. **Optional:** G6 subtitles on TV (after the CORS check), G8 next-lesson queue.

## 4. How each change is checked

- Windows app: extend `viswam-desktop/tests/cast-sender.test.cjs` (fake TV) for volume, metadata, join-existing-session; client typecheck; then on the real Android TV.
- Phone: typecheck; real test on the vivo + Android TV for every item (no automated phone tests exist).
- Tracker rows added per item; commits local only.

## 5. Progress (14 Dec)

- **G5 built:** the server adds `thumbnailUrl` (Bunny's `thumbnail.jpg`, signed like the video) to every Bunny stream reply; the Windows app and the phone send it to the TV as the video picture. Checked: Sheru Bhai's reply carries it and it loads (200 image/jpeg); fake-TV test checks it reaches LOAD; a non-https picture is dropped and the cast still starts.
- **G3 built (Windows app):** the Cast panel shows a TV volume slider (5 % steps) once the TV reports its volume; it follows changes from the TV remote. Fake-TV test covers report + set + bad value. Phone: volume keys, test on device.
- **G7 dropped:** Google's Default Media Receiver (the TV player SkillHour uses) never tells a sender how many other senders are connected, so the app cannot know when to show "Disconnect" instead of "Stop casting". It needs our own TV receiver app (not planned).
- Not yet checked on a real TV: picture on the TV, volume slider.
