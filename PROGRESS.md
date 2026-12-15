# SkillHour / Viswam LMS: release progress

Updated as each step finishes. Branch: `release/viswam-final`, built on `origin/main`.

## Tasks (14 Dec 2026)

| # | Task | Status |
|---|------|--------|
| 1 | Final review of every flow against the QA audit PDF (OMR, casting, Spaces, Bunny) | Done; failures fixed below |
| 2 | Build the SkillHour APK and the Windows EXE, check that both reach the backend | Done. APK `SkillHour.apk` (v1.1.12, code 150, SkillHour release key, 77 MB) has the Railway URL, Cast receiver and OMR scanner inside; EXE `SkillHour-Setup-1.0.6.exe` (unsigned) walked through all 4 roles on Railway |
| 3 | Copy the APK and the EXE to `C:\Users\LENOVO\Downloads\New folder (2)` | Done |
| 4 | Deploy the backend to Railway; push (PDFs we created left out); open the PR | Railway live; branch `release/viswam-final` pushed, PR opened |

## 1. Final review results (local backend + QA database)

| Check | Result |
|---|---|
| Backend unit tests | 42/42 pass |
| OMR engine tests | 78 pass, 2 skipped (private student photos not in the repo) |
| Desktop tests (includes the cast sender) | 19/19 pass |
| Client unit tests (includes desktop cast) | 13/13 pass |
| Mobile type check | Clean |
| OMR end to end (12 steps: publish, scan, review, retry, submit, grade, duplicates) | 12/12 pass |
| Live read sweep, all roles | 90 OK, 0 server errors, 32 handled 4xx |
| DigitalOcean Spaces | Upload OK; signed link 200; plain link 403 (private, correct); delete OK |
| Bunny Stream | API 200, 18 videos; HLS, MP4, thumbnail and embed URLs all load; a cast URL is produced |
| Merge with `origin/main` | Clean apart from 1 conflict, resolved by keeping both sides. Code matches the reviewed tree except the user's 14 Dec OMR PR files |

### What failed, and what was done

| # | Item | Kind | Action |
|---|---|---|---|
| F1 | 2 OMR tests failed: they need real student photos that are not in the repo | Test setup | Fixed: the tests skip when the private photos are absent |
| F2 | NEW-OMR-03 (P1): under glare, filled rows read as blank with no flag | Product bug | Fixed: washed-out rows go to teacher review. Glare test: 4/4 flagged; 33 real photos: 0 false flags; new regression test |
| F3 | NEW-OMR-04 (P2): an already-straightened sheet read only 5/80 | Product bug | Fixed: template-sized images snap to the printed circles. Now 78/80 with exactly the edited rows reported |
| F4 | `BUNNY_CDN_HOSTNAME` empty: content downloads skip the Bunny CDN | Config | Fixed: pull zone `skillhour.b-cdn.net` reads the private Spaces bucket (S3 auth); test file 200 through the CDN; `BUNNY_CDN_HOSTNAME` set on Railway. CDN links are not tokenised |
| F5 | 3 "route missing" results in the sweep | False alarm | The apps only send DELETE there; the sweep probes with GET |
| F6 | The download page serves the old 10 Dec installer | Release step | Fixed by the new EXE build (step 2) |
| F7 | Casting not proven on a real phone and TV | Device test | Needs a phone and a Chromecast/TV on the same Wi-Fi |
| F8 | `origin/main` already contains real student OMR photos (`tmp/omr-real-photos`, `tmp/whatsapp-omr-real`) | Privacy | Reported to the user; only removing them from history (force-push) clears them |
| F9 | Web client type check: ~193 old errors | Old debt | Not touched; none in the changed files |

## Log

- Tools checked: GitHub CLI logged in with write access. Android toolchain ready in `~/android-build` (JDK 17, SDK 36). Railway CLI installed, not logged in.
- The local history (from a zip) shares no commits with `origin/main`, so the PR branch is `origin/main` plus our changes applied on top.
- Fixes F1–F3 made and tested on the PR branch.
- Railway: project `skillhour-backend`, service `skillhour-api`, https://skillhour-api-production.up.railway.app (Dockerfile with Python and OpenCV; volume at `/app/uploads`; QA Atlas database; Atlas access list opened to 0.0.0.0/0 with your OK). Health 200. On Railway: OMR end to end 12/12; read sweep 90 OK, 0 server errors.
- Apps now point at Railway: the placeholder `api.your-domain.com` was replaced in the mobile and desktop config. The web `vercel.json` and the server nginx scripts are unchanged.
- Windows EXE: `SkillHour-Setup-1.0.6.exe` (86 MB, unsigned). Linux needs Wine for the installer step, so it was packaged with Windows Node in `E:\SkillHour\build-final-14dec`. The walkthrough on Railway: 16 screens, all 4 roles, 0 failed API calls.
- APK: release build signed with a new SkillHour key kept outside git (`~/viswam-lms/keys`, back it up).
- Expo SDK 58: checked, not upgraded. See `docs/EXPO_SDK58_UPGRADE_CHECK.md`.
- 14 Dec: Bunny downloads CDN live on Railway; APK signed and checked; both apps copied to New folder (2). Not done: APK login on a phone/emulator, casting on a real TV.
- 14–15 Dec, Samsung TV (no Chromecast): Windows app casts over DLNA (SSDP scan + AVTransport). A local relay adds the DLNA headers Samsung needs for pause/seek. Tested on the real TV: play, pause, seek, stop, volume, end detection. Windows 1.0.7 copied to New folder (2).
- 15 Dec, OTT upload: switching program clears the old program's Class/Subject (web + phone). A video with a Chapter name now goes into that chapter's Paths folder (found by name, else created), so students see it; same when the chapter is renamed. Deployed to Railway. PubG and dde moved into "Viswam" and "Testing"; sri_student2 sees 3 folders.
- 15 Dec, phone: APK 1.1.13 (upload fix) in New folder (2). 1.1.14 adds Samsung/LG casting on Android through a local Expo module (`mobile/modules/skillhour-dlna`: SSDP scan, LAN-only HTTP, relay). Not yet tested on a phone with the TV.
- 15 Dec: overnight the internet dropped to ~5 KB/s, so Railway deploys failed and the TV showed "check your internet connection" (it pulls the video through the PC). Both worked again once the speed returned.
- 15 Dec: web OTT upload (super-admin-ott-studio.tsx) now has the same Chapter dropdown as the Windows/phone forms (program's Paths folders + "+ New chapter"). Old-vs-new UI screenshots (Windows + web) in E:\SkillHour\ui-compare.
- 15 Dec: OTT upload "Publish schedule" (Immediate / One-time / Weekly) now on Windows and phone too (was web only). Web "Where should this video appear?" has Chapter as step 4. Fix: student My Programs chapter lists hid nothing by schedule — now scheduled OTT stays hidden until its window (filterOttByPublishSchedule was never called). Tested: Windows upload into chapter Testing + scheduled upload into Viswam (31 Dec, saved as "scheduled"). App 1.1.15, desktop 1.0.8.
- 15 Dec: fix — tapping the already-selected program in OTT upload emptied Class/Subject (Windows + phone); now ignored. Desktop 1.0.9, app 1.1.16.
- 15 Dec: deployed schedule filter to Railway; first deploy emptied students' My Programs (un-awaited async filter) for a few minutes — fixed with await + regression test, redeployed; verified sri_student2 sees 4 videos and not the 31-Dec scheduled one.
