# Casting and OMR plan

Branch: `fix/omr-casting-dpad`  
Baseline: `30e580138a8a75f372ac29f747870b38539ddd69`  
No `main` push. No Railway or production writes.

## Phase 0 findings

| File:line | Finding |
| --- | --- |
| `mobile/src/lib/ott-display-policy.ts:11-13` | Cast requires `allowCasting && !screenProtection`. Protection and casting are mutually exclusive. |
| `client/src/components/ott/OttStreamPlayerModal.tsx:294` | Windows Cast is hidden whenever `screenProtectionEnabled` is true. |
| `backend/services/ottRestrictionService.js:61-68` | School features store `screenProtection` only. `allowCasting` is absent. Default protection is on. |
| `client/src/components/super-admin/OttSchoolAccessPanel.tsx:529-543` | Super Admin has Screen protection. There is no independent Allow casting switch. Same pattern in `OttDeliverySettings.tsx:149-158`, `super-admin-ott-studio.tsx:1193-1213`, `mobile/.../SuperAdminOttAccessManager.tsx:227-249`. |
| `mobile/src/components/ott/OttNativeApp.tsx:1233,1249` | Players receive hardcoded `allowCasting`. Quota `allowCastingEnabled` is unused. |
| `backend/services/ott-relay.js:91-96` | Relay exists and is covered by `backend/tests/ott-relay.test.js`. `backend/index.js` never attaches it. Other upgrades would be destroyed if `attach` ran as written. |
| `client/src/tv/lib/ott-receiver.ts` | SkillHour TV receiver helper exists. TV pages do not register presence or bind the relay. |
| `client/src/components/ott/DesktopCastControl.tsx:182-183` | Cloud device list is hardcoded empty. Same in `mobile/src/components/ott/OttCastButton.tsx:161-162`. |
| `viswam-desktop/electron/main.cjs:748-788` | Offline playback server listens on `127.0.0.1` and is used by the local player. TVs cannot fetch it. `OttOfflinePlayerModal.tsx` has no Cast control. |
| `backend/services/bunnyOttService.js:244-267` | Signed playback lasts 4 hours and returns `expiresAt`. |
| `backend/services/ottStreamService.js:252-263` | Refresh is refused after 8 hours from `lastViewedAt`. Refresh does not increment views. |
| `client/src/components/ott/DesktopCastControl.tsx:200-206` | Cast refreshes only at start when the URL is near expiry. No in-session renewal loop. |
| `backend/omr/omr_processor.py:53-65` | Preview retries search 24 only after a partial grid or header fit. A first fit with neither stops. |
| `backend/omr/grid_align.py:120-121` | Drift below `0.20 * pitch` is left uncorrected. Keep. |
| `backend/omr/document_detector.py:132-142` | Live framing allows one near-edge corner. Two corners on one edge are rejected. Keep. |
| `client/src/components/super-admin/omr-assessment-management.tsx:2169-2178` | Zero submitted photos shows `0.00 GB`. Keep. |
| `client/src/components/ott/OttWatchFromLink.tsx` | Out of scope. Leave unchanged. |

SkillHour TV web app exists at `/tv/*`. Cloud casting will use that receiver. Ordinary Chromecast and Samsung DLNA stay same-Wi-Fi only.

## Decisions

1. LAN + cloud casting for Student and Teacher, using the existing SkillHour TV receiver. Do not fake cloud casting for LAN-only TVs.
2. Keep the `0.00 GB` submitted-photo badge.
3. Keep the 0.20 pitch drift floor. Add a boundary regression test.
4. One extra preview recovery when the first fit has neither grid nor header. Same-fit acceptance stays 40 inliers and 2 header anchors.
5. Renew signed URLs about 10 minutes before expiry. After 8 hours, revalidate access and continue without a new view. Stop if access is revoked.
6. Keep one near-edge live corner. Add regression coverage.

## Batches

1. Independent `features.allowCasting`. Missing values keep previous effective casting: allowed only when screen protection was off. Failed permission reads fail closed. New schools stay casting-disabled while protection defaults on.
2. Attach authenticated relay at `/api/ott/relay`. Ticket endpoint uses the logged-in user. TV receiver registers. Senders list same-account receivers. Prefer LAN when a verified id matches. Never relay media bytes.
3. Windows offline cast: LAN HTTP Range server, random path, selected TV only, cleanup on stop/logout/close. Do not change `OttWatchFromLink.tsx`.
4. Renewal during local playback and active cast. Preserve position, pause, volume, mute.
5. OMR preview recovery only. Keep decisions 2, 3, 6.
6. Automated tests. Physical devices stay PENDING.
7. Docs listed in the request. Proof stays outside Git.
8. Diff check. Do not push until approval.

## Implementation status

Batches 1–5 are in the working tree. Automated results are in `CASTING_TEST_RESULTS.md` and `OMR_PREVIEW_RESULTS.md`. Physical casting and live API checks remain pending. Nothing has been pushed.

## Compatibility

- Existing installations without `allowCasting` keep the old Cast visibility rule.
- Stream and download API shapes stay the same. Quota and restriction payloads gain `allowCastingEnabled`.
- Relay command names stay `LOAD_MEDIA`, `PLAY`, `PAUSE`, `SEEK`, `VOLUME`, `MUTE`, `STOP`, `REFRESH_SIGNED_URL`, `GET_STATUS`, `DISCONNECT`.
