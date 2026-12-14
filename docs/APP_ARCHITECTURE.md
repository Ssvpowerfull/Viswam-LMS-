# App Architecture — SkillHour / Viswam LMS V2

How each module works end to end, written from the `v2-testing` snapshot (baseline commit `f59e67f`,
extracted from `Viswam-LMS--main.zip`, 2026-12-11). Paths are repo-relative. For commands and rules see
[`AGENTS.md`](../AGENTS.md).

## 1. System map

```
                    ┌────────────── Browser (Vercel) ── client/ (React, Wouter, TanStack Query)
                    │                 └─ /api/* rewrite → vercel.json → http://68.183.90.4:5000   (HUI-022)
 Users ─────────────┼── Windows .exe ── viswam-desktop/ (Electron) → bundled client + local proxy → config.apiProxyTarget (HUI-018)
 (student, teacher, │── Samsung/LG TV ── client/src/tv (Tizen .wgt / webOS .ipk) → VITE_API_URL_PROD direct (HUI-020)
  admin, super-admin)└── Android / iOS / Android TV ── mobile/ (Expo) → mobile/src/lib/api.ts → EXPO_PUBLIC_API_URL (HUI-021)
                                                    │
                                   backend/index.js (Express 4, Mongoose 7, MongoDB)
                                    ├─ routes/{student,teacher,admin,superAdmin,ott,abacus,…}.js
                                    ├─ services/ (business logic: OTT, quotas, CSV import, OMR, AI studio…)
                                    ├─ Bunny Stream (signed OTT playback) · S3-compatible storage (cloud-storage.js)
                                    └─ Python OMR engine backend/omr/ via scripts/omr/omr_worker.py (warm) / omr_scanner.py (cold)
```

All four clients talk to the same REST API. There is no shared JS package between `client/` and `mobile/`:
logic is **mirrored** (e.g. `client/src/lib/key-points-types.ts` ↔ `mobile/src/lib/key-points-types.ts`), so most
audit findings have a "native extension" twin that must be fixed separately.

## 2. Users, auth and routing

**Identity model.** `backend/models/User.js` — `role ∈ {student, teacher, admin, super-admin}`; teachers may also
live in `models/Teacher.js` (passport deserializer merges both). Schools in `School.js`; products/licences in
`Product.js`, `SchoolProductScope.js`.

**Login.** `POST /api/auth/login` (index.js ~1273, via `services/authLoginService.js`) issues a JWT; `POST
/api/auth/refresh` rotates; `GET /api/auth/me` returns the verified user; sessions are single-device
(`services/sessionAuthService.js`; a newer login supersedes → `401 SESSION_SUPERSEDED`).

**Registration.** `POST /api/auth/register` (index.js ~1456) is **unauthenticated** and saves `role` from the
request body (any enum value, including `admin`/`super-admin`). Client `client/src/pages/auth/register.tsx`
offers Student / School admin. → **HUI-074 (P1)**.

**Server authorization.** `middleware/auth.js` (`verifyToken` + session check, `verifySuperAdmin`, `verifyAdmin`,
`authorizeRoles`, `extractAdminId`), `schoolAdminScope.js` (school ownership), `studentProductAccess.js`
(product/class scope), `omrSchoolAccess.js`, `abacusRoles.js`. `index.js` also has an inline `requireAuth`
(JWT only, no session check) used for `/api/auth/me`, `/api/admin`. Both fall back to the literal
`'your-secret-key'` when `JWT_SECRET` is unset (**NEW-SEC-02**, not in PDF). `index.js` registers
unauthenticated `/api/debug/*` handlers that list users and create/reset accounts (**NEW-SEC-01**, not in PDF).

**Web routing.** `client/src/App.tsx` — flat Wouter `<Switch>` of lazy pages per role prefix (`/dashboard`,
`/teacher/*`, `/admin/*`, `/super-admin/*`, `/abacus/*`, `/edu-ott/*`, `/tv/*`). The only global gate is
`StudentProfileGate` (profile-completion redirect for students); **no role guard at route entry**, so
`/super-admin/dashboard` renders for anyone and the page itself forces `role='super-admin'` into local state
(**HUI-012**). Data access is still protected by backend middleware.

**Native routing.** `mobile/app/_layout.tsx` (Expo Router stack) → `app/index.tsx` resolves
`resolvePostLoginPathSync(user)` from `src/lib/auth.tsx` and redirects into `app/<role>/`. Android TV reuses the
same app with `useDeviceFormFactor() === 'tv'` layouts, `TvRoleTabBar`, and `mobile/tv/useAndroidTvRemote.ts`.

**Desktop.** `viswam-desktop/electron/main.cjs` serves the bundled client on `127.0.0.1:4173` and proxies `/api`
to `resolveApiProxyTarget()` (env `VISWAM_API_URL` → `config.default.json.apiProxyTarget` → hardcoded
`http://68.183.90.4:5000`). Packaged builds force the public HTTP IP when the target is a LAN address.
`preload.cjs` exposes `window.viswamDesktop` (file save, offline OTT via `electron/ott-offline.cjs`).

## 3. Client data layer (root of Part B)

```
screen component ──► feature helper (client/src/lib/**, mobile/src/lib/**) ──► fetch / saFetch ──► API
        ▲                       │
        └── useState / Query ◄──┘  many helpers: if (!res.ok) return [] | null | 0   ← 63 findings
```

- `queryClient.ts`: `apiRequest`/default `queryFn` throw on non-OK; queries never retry or go stale.
- Feature helpers decide failure semantics individually. The audited pattern is *collapse to empty*, after which
  the screen shows "No X yet" / `0` / hides a section. High-fan-out helpers (caller count from `git grep`):
  `client/src/lib/products.ts › fetchProducts` (16), `mobile/src/lib/super-admin/products.ts › fetchProducts` (13),
  `client/src/lib/products.ts › fetchAdminProductWorkspace` (11), `mobile/src/lib/ott-api.ts › fetchOttQuota` (6),
  `mobile/src/lib/admin-api.ts › fetchAdminProductWorkspace` (6). Full table in `QA_MASTER_PLAN.md` §Phase 3.
- `mobile/src/lib/super-admin/fetch.ts › saFetch` already returns `{ ok, status, data }`; the loss of status
  happens in the per-feature wrappers above it.

## 4. OTT streaming, offline downloads and quota

**Catalog.** Student `GET /api/student/ott/*` (router `routes/ott.js` mounted under `routes/student.js:243`),
teacher/admin/super-admin equivalents; services `ottService.js`, `ottVideoStorage.js`, `ottVideoProvisionService.js`.

**Streaming.** `POST /api/student/ott/stream/request` → `ottStreamService.js` → `bunnyOttService.js` builds a
Bunny embed/HLS/MP4 URL signed with `expires = now + 4h` (`bunnyOttService.js` ~247-273) and a `castUrl`.
`ottMonthlyStreamService.js` tracks stream usage; `ottRestrictionService.js` + `constants/ottDelivery.js` decide the
school's delivery mode (default **download-only**; TV/mobile clients wrongly default to hybrid on a failed read —
HUI-081).

**Downloads & quota.** `POST …/downloads/request` → `ottDownloadService.js › createOttDownloadEntitlement`
creates one `OttDownload` row per user/video with `bytes` and `monthKey = currentMonthKey()` **at entitlement
time** (not on verified transfer). Repeat requests reuse the existing entitlement, so a later month may record
nothing. School/user caps: `getQuotaLimits()` (school monthly GB, default per-student GB, reset day),
`getStudentOverrideGB()`. Super-admin OTT access UI: `client/src/components/super-admin/OttSchoolAccessPanel.tsx`
reads totals/peaks via `curriculumHubController.js` (~772) → explains **HUI-103** (0 B is a valid reading when
no current-month entitlements exist).

**Offline playback.**
- Web TV: IndexedDB store `client/src/tv/lib/tv-offline-store.ts`, pages `TvDownloads.tsx`, `TvOfflinePlayer.tsx`.
- Desktop: `viswam-desktop/electron/ott-offline.cjs` + `client/src/lib/desktop-ott-offline.ts`.
- Mobile: `mobile/src/lib/ott-offline.ts` (file system + persisted index, account-scoped via
  `ott-offline-scope.ts`), player `OttOfflineVideoPlayer.tsx`, library `OttDownloadsLibrary.tsx`.

## 5. Casting and audio (mobile)

- `OttCastButton.tsx`: keeps the native `CastButton` (MediaRouteButton) mounted but covers it with a full-size
  `Pressable` that calls `GoogleCast.showCastDialog()` with retries → iOS 14+ first-use local-network permission
  never gets the native tap (**C-01**). Only Google Cast receivers are discoverable; Miracast/Smart View/Screen
  Share-only TVs are not (**S-01**). Permissions: `ott-cast-permissions.ts`; discovery: `ott-cast-discovery.ts`.
- `OttCastMediaLoader.tsx`: on a remote client, `loadMedia` with BUFFERED then LIVE fallback; failures only reset
  `loadedKeyRef` — no UI (**C-03**); reconnect reuses the same signed URL (**S-02**, 4 h expiry).
- Offline cast: `ott-offline-cast.ts` runs a LAN static HTTP server (`@dr.pogodin/react-native-static-server`)
  serving the downloaded MP4; `OttOfflineVideoPlayer.tsx` stops it in its effect cleanup → TV stream dies when
  the phone player unmounts (**C-02**).
- Volume: custom controls `OttPlaybackControls.tsx` have no volume/mute; native controls disabled in
  `OttStreamPlayer.tsx`/`OttOfflineVideoPlayer.tsx` (**V-01**); no remote-volume API for Cast (**V-S03**).
  Abacus bead sounds set a global `doNotMix` audio mode (`lib/abacus/bead-sounds.native.ts`, **V-S01**);
  `ViswamAudioPlayer.tsx` only sets `playsInSilentMode` (**V-S02**).
- Web/Electron: no Cast/AirPlay sender; `SecureStreamVideo.tsx` sets `disableRemotePlayback` (**S-03**).

## 6. Smart TV (web) focus / remote system

- Entry `client/src/tv/TvApp.tsx` (hash router when `VITE_TV_BUILD=true`; also mounted at `/tv/*` in the web app,
  which is how it can be tested in a desktop browser).
- `hooks/useTvFocus.ts`: window-level capture `keydown`; focusables are `[data-tv-focusable="true"]` inside the
  page container ref; movement is **index arithmetic on a fixed `columns` count** (TvHome 3, TvDownloads 3,
  TvOttBrowse 4, TvLogin 1) regardless of the responsive CSS grid or multiple actions per card (**AUD-01/02**).
  Bottom nav is a separate `[data-tv-nav]` root; the header (Logout) is outside both (**AUD-03**).
- `hooks/useTvRemote.ts`: another window-capture listener for Back keys (`Escape`, `Backspace`, `XF86Back`, Tizen
  keyCode 10009). Both `TvShell` and the player overlays install one → one Back fires two callbacks (**AUD-05**);
  page focus keeps handling arrows/Enter while a player overlay is open (**AUD-04**).
- Packaging: `vite.tv.config.ts` → `client/tv/www` → `tv/scripts/package-{wgt,ipk}.mjs`; the config hardcodes the
  HTTP production API as default (**HUI-020**).
- Android TV is native (section 2), not this code.

## 7. OMR scanning pipeline

```
Teacher phone (mobile/src/components/omr/scanner/)
  CameraEngine.ts ─ live frames 960px / JPEG 0.55 ─► POST /api/teacher/omr/detect-live (every ~400 ms, 4 s server timeout)
        ◄── quad + 400-mark signature; OmrDocumentScanner.tsx + CaptureOverlay.tsx draw corners/outline
  2 stable ticks + 450 ms hold → full-quality photo → POST /api/teacher/omr/jobs (multer upload)
backend: omrJobController.js → omrWorker.js / omrScanService.js → python scripts/omr/omr_worker.py (warm) or omr_scanner.py
  backend/omr/: document_detector → perspective_correction → template_alignment (corner markers)
              → scanner.py ring/grid fit (512-629), bubble centers + thresholds (1355-1400), answer decode (2031-2086)
              → roll_grid.py / roll_number_detector.py → confidence.py (cap at 2288-2292) → results.py (JSON contract)
  → teacher review/save → deterministic key comparison (omrService.js, omrRanking.js) → results/leaderboards
```

Template: `backend/scripts/omr/omr_template.json`. Live geometry is **not** reused for the full scan (it re-detects).
The overlay turns green on "document + quad", not on real capture readiness (**OMR-01**). Same-sheet captures
decode differently because sampled bubble centres drift (≤20.57 px) after rectification (**OMR-02**); the roll
grid has no independent registration (**OMR-03**); confidence is flat 0.78 (**OMR-04**); full scan median ~7 s
(**OMR-05**). Tests: `backend/omr/tests/*.py`, `backend/scripts/test-omr-*.mjs`; fixtures missing.

## 8. Other modules (for orientation)

| Module | Backend | Web | Native |
|---|---|---|---|
| Learning paths / programs | `productService.js`, `pathTopicFolderService.js`, `routes/student.js` | `pages/learning-paths.tsx`, `components/super-admin/StreamingLearningPathsBrowse.tsx`, `lib/learning-paths-catalog.ts` | `src/components/learning-paths/`, `lib/learning-paths-catalog.ts` |
| Exams / quizzes / practice | `superAdminExamController.js`, `examModuleController.js`, `questionController.js` | `pages/student-exams.tsx`, `pages/quiz.tsx`, `pages/practice-tests.tsx`, `components/super-admin/exam-management.tsx` | `src/components/student/StudentExamsNative.tsx`, `super-admin/SuperAdminExams*` |
| Periods / timetable | `periodController.js`, `productPeriodController.js`, `timetableController.js` | `lib/periods.ts`, `lib/product-periods.ts` | `lib/periods.ts`, `PeriodDetailView.tsx` |
| Daily Dose | `dailyDoseController.js`, `services/dailyDoseService.js` | `components/daily-dose/` | `src/components/daily-dose/` |
| AI Content Studio | `aiContentStudioController.js`, `services/aiStudio/` | `components/ai-content-studio/` | `super-admin/SuperAdminAiContentStudioManager.tsx` |
| Gamification | `gamificationService.js` | `lib/gamification/`, `learning-ecosystem/` | `lib/gamification.ts` |
| Abacus | `routes/abacus.js`, `abacusPortal.js` | `pages/abacus/`, `components/abacus/`, `lib/abacus-api.ts` | `app/abacus/`, `src/components/abacus/` |
| CSV imports | `services/{school,student,teacher}CsvImport.js` | `lib/{school,student,teacher}-csv.ts` | `lib/{super-admin/school,student,teacher}-csv.ts` |
| Analytics / platform intelligence | `platformIntelligenceService.js`, `moduleUsage*` | `pages/super-admin-analytics.tsx` | `app/super-admin/analytics*` |
