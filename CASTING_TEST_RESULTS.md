# Casting test results

Date: 2026-12-23. Branch `fix/omr-casting-dpad`. No physical TV or phone was used.

| Test | Result |
| --- | --- |
| Backend `node --check` on changed modules | PASS — automated |
| Backend policy, relay, refresh tests | PASS — automated, 9/9 |
| Client cast policy, desktop cast, renewal delay tests | PASS — automated, 9/9 |
| Client `tsc --noEmit` | PASS — automated |
| Client production build | PASS — automated |
| TV production build | PASS — automated |
| TV D-pad focus tests | PASS — automated, 4/4 |
| Electron Chromecast, DLNA, offline Range tests | PASS — automated, 28/28 |
| Mobile DLNA tests | PASS — automated, 7/7 |
| Mobile display-policy tests | PASS — automated, 2/2 |
| Mobile `tsc --noEmit` | PASS — automated |
| Android Expo export | PASS — automated, 2262 modules |
| Cross-account relay rejection | PASS — automated, simulated sockets |
| Cross-school live API rejection | PENDING LIVE CONFIGURATION |
| Unauthorized stream refresh after revoke | PENDING LIVE CONFIGURATION |
| Signed URL renewal with fake timers beyond delay math | PENDING — only delay unit tests ran |
| 4-hour, 8-hour, 12-hour playback | PENDING REAL DEVICE |
| Windows student/teacher cast on hardware | PENDING REAL DEVICE |
| Android student/teacher cast on hardware | PENDING REAL DEVICE |
| Cloud cast between two networks | PENDING REAL DEVICE |
| Samsung and Chromecast physical playback | PENDING REAL DEVICE |
| Backend startup against local Mongo | PENDING LIVE CONFIGURATION — this workspace has no local `.env` |

Simulated relay tests are not physical cloud-cast verification.

## Commands

```text
cd backend
node --test tests/ottCastPolicy.test.mjs tests/ottStreamRefresh.test.mjs tests/ott-relay.test.js

cd client
node --test src/lib/ott-cast-policy.test.ts src/lib/ott-stream-renewal.test.ts src/lib/desktop-cast.test.ts src/tv/hooks/useTvFocus.test.ts
npx tsc --noEmit --incremental false --pretty false
npm run build
npm run build:tv

cd viswam-desktop
node --test tests/cast-sender.test.cjs tests/dlna-sender.test.cjs tests/ott-offline-cast.test.cjs

cd mobile
node --test src/lib/dlna/dlna-core.test.mjs src/lib/ott-display-policy.test.ts
npx tsc --noEmit --incremental false --pretty false
npx expo export --platform android
```
