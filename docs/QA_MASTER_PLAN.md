# QA Master Plan — SkillHour / Viswam LMS V2 (`v2-testing`)

**Status: DRAFT — awaiting your approval. No source code or UI has been changed.**
**Fix scope = the PDF only.** 100 % of `SkillHour_Consolidated_QA_Audit_Report.pdf`: 109 UI/quota items (101
confirmed + 7 suspected + HUI-103), 6 casting, 4 volume/audio, 5 TV navigation, OMR-01 and the 4 OMR work items
taken from its OMR section, and its 3 appendix re-reviews: **132 tracker rows**. Every UI problem the PDF lists
is fixed in Phases 2–4.

**Outside the PDF = report only.** Anything found that the PDF does not list is reported and **not fixed until the
company approves it**: 6 security/tooling rows (NEW-SEC-01…05, NEW-DEV-01, last section of the tracker) and 14 UI
findings (UI-01…15 except UI-10, sent as [UI_FINDINGS_NOT_IN_PDF.md](UI_FINDINGS_NOT_IN_PDF.md)). Every ID has a
row in [QA_FIX_TRACKER.md](QA_FIX_TRACKER.md) (138 rows); file/function mapping in
[REQUIREMENTS_MAP.md](REQUIREMENTS_MAP.md).

## 0. Ground rules for execution

- One phase at a time on local branch `v2-testing` (baseline `f59e67f`). Within a phase, small batches; each batch
  ends with typecheck/build of touched packages + its tests + tracker update.
- **Phase gate:** CodeRabbit review of the phase diff → fix valid findings → re-run checks → local commit
  `fix(phase-N): <IDs>` → tracker `CodeRabbit Status` filled. Never push.
- Engineering rules in [AGENTS.md §5](../AGENTS.md) apply (no fake data, 4-state contract, fix at the shared
  helper + every caller, no silent catches, server-side authority, HTTPS in prod, no new deps unless listed here).
- `[DEVICE]` / `[STAGING]` items are never marked Done from local work; they go to the Stage 3 sign-off list.

## 1. New test tooling (needs approval — new devDependencies)

| Package | Add | Why |
|---|---|---|
| `client/` | `vitest`, `jsdom`, `@testing-library/react` (devDeps) | 4-state matrix tests for screens/helpers, TV D-pad tests in jsdom with mocked layout rects. |
| `mobile/` | `vitest` (devDep), pure-TS lib tests only (no RN rendering) | Helper contract tests (non-OK → error, never `[]`), cast/offline-server lifecycle logic extracted into testable functions. |
| `backend/` | none — built-in `node:test` (Node ≥18, per backend engines) | `index.js` connects Mongo + listens on import, so handlers under test (register role allowlist, debug-route removal, JWT secret guard) are extracted into small modules first. |
| OMR | none new — Linux venv from `backend/requirements.txt` (+ `pytest` if absent from it) | `.omr-test-deps/` is Windows-only. |
| Browser evidence | none in repo — `tools/mock-api.mjs` (outside the repo, Node `http`) | Serves `/api/auth/me` + per-endpoint 200/empty/500/delay fixtures to the Vite dev server so gstack `/browse` can screenshot authenticated screens and the 4 states **without a database or production access**. |

## 2. Phases

### Phase 1 — P1 Security & Auth (7 PDF IDs)

| ID | Planned change | Proof |
|---|---|---|
| HUI-074 | Backend `/api/auth/register`: only `student` (reject any other `role` with 400; also stop accepting `super-admin`, which the enum allows today). Client `register.tsx`: remove the role selector. | node:test (role admin/teacher/super-admin → 400, none → student); screenshot of register page. |
| HUI-012 | Add a role route guard in `App.tsx` for `/super-admin/*`, `/admin/*`, `/teacher/*` using the existing `fetchAuthUser()` (`/api/auth/me`); remove the forced `role:"super-admin"`, fallback identity/email and `localStorage.userRole` write from `super-admin-dashboard.tsx`. | vitest route-guard matrix (no token / student / admin / super-admin); screenshots. |
| HUI-014 | Web + native CSV templates → header-only (or obviously invalid placeholders, no passwords). Backend importers reject rows that match the shipped example rows/passwords. | vitest on template text; node:test on the importer check. |
| HUI-018 · 020 · 021 · 022 | Production origins become HTTPS-only and configurable: Vercel rewrite → `https://<API_DOMAIN>`; `vite.tv.config.ts` fails a production TV build when `VITE_API_URL_PROD` is not `https://`; Electron refuses a plain-HTTP proxy target when packaged (localhost/LAN allowed only in dev); mobile `api.ts`/`eas.json` production + TV profiles use HTTPS; remove production cleartext (Android) and ATS (iOS) exceptions, keep them for dev profiles only. | `git grep -n "http://68.183.90.4"` = 0 outside dev-only code; failing-build test; **[STAGING]** needs the domain (blocker B1). |

### Phase 2 — Part A company requirements

**Req 1 — Hardcoded UI (11) + OTT quota (HUI-103)**

| ID | Planned change |
|---|---|
| HUI-001 · 015 | `learning-paths.tsx`: delete fabricated subjects and demo identity; render error + Retry / sign-in state. |
| HUI-002 | `subject-content.tsx`: delete "Sample Subject"/demo copy/4.5 rating; unavailable/error state. |
| HUI-003 · 004 | `class-dashboard.tsx`, `teacher-management.tsx`: delete mock classes/staff; clear rows + error state. |
| HUI-005 | `/tests` page calls `/api/practice-tests` and `/api/test-attempts`, which **do not exist in the backend**. Decision D5: remove the dead page/route (recommended) or wire it to the real quiz endpoints with the authenticated user id + server ownership. |
| HUI-013 | `dashboard.tsx`: bind Questions Solved / Rank / exam count to a real stats response or show "—/unavailable" until loaded. |
| HUI-033 | `AiStudioWizard.tsx`: send `selectedBook.board` (or omit and let the backend derive it). |
| HUI-036 | `export-pdf.ts`: report the real page count from jsPDF (`getNumberOfPages()`), or omit the field. |
| HUI-067 | `exam-questions-csv.ts`: header-only template; importer rejects unchanged example rows. |
| HUI-099 | `key-points-types.ts` (web + native), preview, PDF export: keep missing metadata missing; no badges/counts unless supplied. |
| HUI-103 | Backend test proving current behaviour (new entitlement, month rollover, repeat download). UI: distinguish failed read vs valid 0 B. If policy D3 says "count actual monthly transfers", add monthly transfer accounting separate from the persistent entitlement. **Recommend pulling HUI-006/007/008/048 into this batch** — same files (`OttSchoolAccessPanel.tsx`, `ottDownloadService.js`, `curriculumHubController.js`). |

**Req 2 — Casting** — C-01: on iOS let the native `CastButton` receive the first tap (remove the overlay on iOS / until permission granted), keep the overlay path on Android. C-02: move LAN server lifetime from the player component to the Cast session (stop on session end/disconnect, not on unmount). C-03: show receiver load error + safe code + Retry. S-02: on retry/reconnect re-request a fresh signed URL (`stream/request`) instead of reusing the resolved one. S-01, S-03: product decision D4 — document "Google Cast only" (and mobile-only casting) or build separate mirroring/web sender work. Local proof: unit tests on the extracted lifecycle/refresh logic; **[DEVICE]** for real receivers.

**Req 3 — Volume/Audio** — V-01: add accessible mute + volume (expo-video player `muted`/`volume`) to `OttPlaybackControls`, or document system volume (D4). V-S01: scope Abacus audio mode (mix/duck) and restore the previous mode on unmount. V-S02: define interruption/background behaviour (D4) and configure it. V-S03: keep native Cast controls; document receiver vs phone volume. **[DEVICE]** for all real-volume checks.

**Req 4 — TV D-pad** — Rewrite `useTvFocus` movement per the Modern Web Guidance `spatial-navigation` guide: read live `getBoundingClientRect()` per key press. A candidate counts only if its near edge is past the current element's far edge. Prefer candidates that overlap on the perpendicular axis, then fall back to `gap + w·offset` scoring. Call `preventDefault()` **only** when a move happens, so the page still scrolls at edges. This works for any column count and for multi-action cards (AUD-01/02). One focus scope covering header + content + bottom nav with defined transitions (Logout reachable) — AUD-03. Overlay ownership: run the stream/offline players as a modal `<dialog>` (`showModal()` gives an inert page, focus containment and focus return to the invoker) where the TV engine supports it, with a feature-detected fallback that disables page focus and restores the invoking card (AUD-04). One Back dispatcher (stack): topmost overlay consumes Back; shell handler only when nothing is open — AUD-05. Proof: vitest + jsdom keyboard tests with mocked rects at 1/2/3/4 columns; browser screenshots of focus ring at `/tv/*`; **[DEVICE]** Tizen/webOS.

**Req 5 — OMR** — OMR-01: explicit overlay states (sheet found → aligned → ready → capturing); green only when capture gates pass. OMR-05 first (no fixtures needed): stage timers in the worker JSON, cold/warm table. OMR-02/03/04 need fixtures + ground truth (B2): rectification residual check vs template with review-required when above bound; independent roll-grid registration with "flag, don't guess"; confidence recalibrated after geometry. Proof: pytest + regression runner with drift (px), same-sheet agreement %, roll accuracy, stage timings.

### Phase 3 — API & storage error handling (63)

**Contract.** Feature helpers **throw** on non-OK/network/parse failure (web: same as `apiRequest`; mobile: an
`ApiError` carrying `status` from `saFetch`/`apiFetch`). Screens own a 4-state view: `loading` → `error + Retry`
→ `confirmed empty` → `data`. UI pieces: web — one small `LoadErrorState` (shadcn `Alert` + `Button`, no new
dependency); native — existing `DsEmptyState` (already has `actionLabel`/`onAction`) with error copy. IndexedDB/
file-system reads get `catch` + `finally` (HUI-017, HUI-S04).

**Caller risk.** Changing a helper's failure contract changes every caller, not just the audited one. Helpers
with ≥2 callers (whole-package `git grep -w`; heuristic — exact list re-checked per batch and recorded in the
tracker row):

| Helper | File | Callers (git grep, whole package) | IDs |
|---|---|---|---|
| `fetchProducts` | `client/src/lib/products.ts` | 16 | HUI-029 |
| `fetchProducts` | `mobile/src/lib/super-admin/products.ts` | 13 | HUI-096 |
| `fetchAdminProductWorkspace` | `client/src/lib/products.ts` | 11 | HUI-042 |
| `fetchOttQuota` | `mobile/src/lib/ott-api.ts` | 6 | HUI-048 |
| `fetchAdminProductWorkspace` | `mobile/src/lib/admin-api.ts` | 6 | HUI-042 |
| `fetchDashboardBootstrap` | `mobile/src/lib/student.ts` | 5 | HUI-051, HUI-091 |
| `fetchProductCurriculum` | `client/src/lib/products.ts` | 5 | HUI-059 |
| `fetchTeacherLearningPaths` | `mobile/src/lib/teacher-api.ts` | 5 | HUI-061 |
| `fetchAdminSchoolOttQuota` | `client/src/lib/ott/quota-api.ts` | 5 | HUI-081 |
| `getOfflineFile` | `mobile/src/lib/ott-offline.ts` | 5 | HUI-S04 |
| `fetchTeacherDashboard` | `mobile/src/lib/teacher-api.ts` | 4 | HUI-019 |
| `fetchSchoolAdmins` | `mobile/src/lib/super-admin/admins.ts` | 4 | HUI-044 |
| `fetchAbacusPracticeResults` | `mobile/src/lib/abacus/portal.ts` | 4 | HUI-073 |
| `fetchTeacherDashboard` | `client/src/lib/teacher-api.ts` | 3 | HUI-019 |
| `fetchAdminPeriods` | `client/src/lib/periods.ts` | 3 | HUI-029 |
| `fetchTeacherPeriods` | `client/src/lib/teacher-api.ts` | 3 | HUI-060 |
| `fetchAbacusPracticeResults` | `client/src/lib/abacus-api.ts` | 3 | HUI-073 |
| `resolveOttMode` | `mobile/src/lib/ott-api.ts` | 3 | HUI-081 |
| `loadStreamingLearningPathCatalog` | `mobile/src/lib/learning-paths-catalog.ts` | 3 | HUI-100 |
| `normalizeKeyPoint` | `mobile/src/lib/key-points-types.ts` | 2 | HUI-099 |
| `fetchStudentOttCatalog` | `client/src/lib/ott/quota-api.ts` | 2 | HUI-048 |
| `GAMIFICATION_BADGES` | `client/src/lib/gamification/constants.ts` | 2 | HUI-047 |
| `fetchOttSchools` | `mobile/src/lib/super-admin/ott.ts` | 2 | HUI-006 |
| `fetchProductPeriods` | `mobile/src/lib/super-admin/periods.ts` | 2 | HUI-029 |
| `fetchSchoolOttWatchLog` | `client/src/lib/super-admin/school-ott-analytics.ts` | 2 | HUI-043 |
| `fetchTeacherLearningPaths` | `client/src/lib/teacher-api.ts` | 2 | HUI-061 |
| `fetchTeacherOttCatalog` | `client/src/lib/ott/quota-api.ts` | 2 | HUI-063 |
| `fetchAdminClasses` | `mobile/src/lib/admin-api.ts` | 2 | HUI-087 |
| `fetchCalendarEvents` | `mobile/src/lib/super-admin/calendar.ts` | 2 | HUI-092 |

**Batches** (by shared helper, web + native twin together): (a) products/workspace/curriculum/learning-path catalog (HUI-029, 040, 042, 059,
068, 070, 096); (b) OTT catalog/quota/analytics (HUI-006, 026, 043, 056, 062, 063, 066, 069, 081, 097); (c) teacher
(HUI-019, 060, 061, 064, 065); (d) student (HUI-049, 050, 051, 052, 073, 076, 077, 078, 079, 091, 100); (e) admin/
super-admin lists (HUI-009, 010, 011, 027, 028, 039, 044, 053, 054, 055, 058, 071, 072, 080, 087, 092, 095,
098); (f) AI studio (HUI-030, 031, 032, 034, 035); (g) abacus (HUI-024, 025, 086); (h) daily dose (HUI-037, 088); (i) local
storage (HUI-017, 041). Proof per screen: 200 data / 200 empty / 500 + network → error + Retry / Retry → 200.

### Phase 4 — Misleading UI (15), calculations (5), suspected (7), appendix (3)

Misleading: explicit operation status instead of substring colouring (HUI-007, 016); allow zoom (HUI-023);
"no upcoming rotation" state (HUI-038); null quota ≠ 0 GB (HUI-048); wire or remove dead top-bar controls
(HUI-057); environment-neutral outage copy (HUI-075); platform-correct store copy (HUI-082, needs iOS URL);
empty workbook ≠ failure (HUI-083); admin presentation (HUI-084, 089); remove fake per-subject % (HUI-090);
paginate AI records (HUI-094); keep original download dates (HUI-101); real Continue Watching / Recently Added or
relabel (HUI-102). Calculations: one valid quota range (HUI-008); server XP/coins/level/badges are the truth
(HUI-045, 046, 047); local month (HUI-093). Suspected: verify first, fix only if confirmed (HUI-S01…S07; S05/S06
need product answers). Appendix: re-review APX-01…03 and log "defect" or "no defect".

### Outside the PDF — awaiting company approval (not scheduled)

Planned changes are written down so the company can decide; none is done until it approves. Full rows in the
last section of [QA_FIX_TRACKER.md](QA_FIX_TRACKER.md).

| ID | Planned change (if approved) | Proof |
|---|---|---|
| **NEW-SEC-01** (not in PDF, proposed P0) | Remove the unauthenticated `/api/debug/*` handlers in `backend/index.js` (`fix-user` resets any account's password / creates admins and returns the password; `users` lists accounts; `create-*`). If any are needed for local work, mount them only when `NODE_ENV==='development'` **and** the request is from localhost. | node:test: every `/api/debug/*` → 404 with production env. |
| **NEW-SEC-02** (not in PDF) | One `getJwtSecret()` used by all 20 `JWT_SECRET ||` fallback sites; process refuses to start in production without `JWT_SECRET`. | node:test on the module + startup check. |
| **NEW-SEC-03** | Remove the hard-coded super-admin password; authenticate super-admins from the database only. Company changes the live password. | node:test: old in-code password → 401. |
| **NEW-SEC-04** | Company revokes the committed Gemini key and rotates three committed Atlas passwords; remove hard-coded fallbacks; secret scan in CI. | `git grep` = 0; company confirms rotation. |
| **NEW-SEC-05** | Seed scripts read credentials from env vars and refuse production. | Seed without env → clear error. |
| **NEW-DEV-01** | `seed:all` sets `username` via `usernameFromEmail()`. | `seed:all` succeeds on an empty database. |
| **UI-01…15** (not UI-10) | As written in [UI_AUDIT_REPORT.md](UI_AUDIT_REPORT.md) §A; UI-15 in [UI_FINDINGS_NOT_IN_PDF.md](UI_FINDINGS_NOT_IN_PDF.md). | Before/after screenshots. |

**Local housekeeping already done at the user's request** (not a delivered fix; revert with `git revert cef8d9d`
if the company wants the diff limited to PDF items): the company `.env.example` templates and the env-writer
scripts that held committed secrets were archived to `~/viswam-lms/company-env-archive-2026-12-11.zip` and removed.

## 3. Files touched by more than one phase

Edit order follows phase order; a later phase re-reads the file. Where noted, batching is recommended.

| File | Phases → IDs |
|---|---|
| `client/src/pages/super-admin-dashboard.tsx` | P1: HUI-012 · P3: HUI-011 · P4: HUI-057 |
| `backend/controllers/aiContentStudioController.js` | P2-R1: HUI-036 · P3: HUI-030 · P4: HUI-094 |
| `client/src/components/super-admin/OttSchoolAccessPanel.tsx` | P2-R1: HUI-103 · P3: HUI-006 · P4: HUI-007, HUI-008 |
| `mobile/src/lib/super-admin/school-csv.ts` | P1: HUI-014 · P4: HUI-016 |
| `viswam-desktop/electron/main.cjs` | P1: HUI-018 · P4: HUI-S02 |
| `client/src/lib/api-config.ts` | P1: HUI-020 · P4: HUI-075 |
| `mobile/app.config.ts` | P1: HUI-020, HUI-021 · P2-R3: V-S02 |
| `client/src/pages/learning-paths.tsx` | P2-R1: HUI-001, HUI-015 · P4: HUI-045 |
| `client/src/pages/dashboard.tsx` | P2-R1: HUI-013 · P4: HUI-S01, HUI-S03 |
| `client/src/components/ai-content-studio/AiStudioWizard.tsx` | P2-R1: HUI-033 · P3: HUI-034 |
| `backend/services/ottDownloadService.js` | P2-R1: HUI-103 · P4: HUI-008 |
| `backend/controllers/curriculumHubController.js` | P2-R1: HUI-103 · P4: HUI-007, HUI-008 |
| `mobile/src/components/ott/OttCastButton.tsx` | P2-R2: C-01, S-01 · P2-R3: V-S03 |
| `mobile/src/components/ott/OttOfflineVideoPlayer.tsx` | P2-R2: C-02 · P2-R3: V-01 |
| `mobile/src/components/ott/OttCastMediaLoader.tsx` | P2-R2: C-03, S-02 · P2-R3: V-01, V-S03 |
| `client/src/components/ott/OttStreamPlayerModal.tsx` | P2-R2: S-03 · P2-R3: V-S03 |
| `client/src/components/ott/OttOfflinePlayerModal.tsx` | P2-R2: S-03 · P2-R3: V-S03 |
| `client/src/tv/components/TvStreamPlayer.tsx` | P2-R3: V-S03 · P2-R4: AUD-05 |
| `client/src/tv/components/TvOfflinePlayer.tsx` | P2-R3: V-S03 · P2-R4: AUD-05 |
| `client/src/tv/pages/TvOttBrowse.tsx` | P2-R4: AUD-01, AUD-04 · P3: HUI-081 |
| `client/src/tv/pages/TvHome.tsx` | P2-R4: AUD-02, AUD-03 · P3: HUI-063 |
| `client/src/tv/pages/TvDownloads.tsx` | P2-R4: AUD-02, AUD-04 · P3: HUI-017 |
| `mobile/src/components/super-admin/SuperAdminOttAccessManager.tsx` | P3: HUI-006 · P4: HUI-007, HUI-008 |
| `backend/controllers/superAdminController.js` | P3: HUI-010 · P4: HUI-016 |
| `mobile/src/components/super-admin/SuperAdminSchoolsManager.tsx` | P3: HUI-044, HUI-096 · P4: HUI-016, HUI-S06 |
| `mobile/src/lib/student.ts` | P3: HUI-051, HUI-091, HUI-100 · P4: HUI-090 |
| `client/src/lib/ott/quota-api.ts` | P3: HUI-056, HUI-063, HUI-081 · P4: HUI-048 |
| `mobile/src/components/omr/OmrResultsViews.tsx` | P3: HUI-079 · P4: HUI-S07 |
| `mobile/src/components/omr/OmrLeaderboardViews.tsx` | P3: HUI-079 · P4: HUI-S07 |
| `mobile/src/components/ott/OttNativeApp.tsx` | P3: HUI-081 · P4: HUI-089 |
| `mobile/src/lib/ott-api.ts` | P3: HUI-081 · P4: HUI-048 |
| `mobile/src/components/student/StudentLearnScreen.tsx` | P3: HUI-091 · P4: HUI-090 |
| `mobile/src/components/super-admin/SuperAdminCalendarManager.tsx` | P3: HUI-092 · P4: HUI-093 |

## 4. Blockers and decisions needed

| # | Blocker / decision | Blocks | Default if you don't answer |
|---|---|---|---|
| B1 | **Production HTTPS API domain** (deploy scripts only contain `api.your-domain.com` placeholders) | HUI-018/020/021/022 staging proof | Code fails closed with an `API_DOMAIN` placeholder; marked `[STAGING]`. |
| B2 | **OMR fixtures** (`backend/scripts/omr/_test_fixtures/…`, e.g. `sheet_arjun_42.jpg`, `sheet_yashodha_49.jpg`), several photos of the same physical sheet, its answer key and roll number | OMR-02/03/04 acceptance; 2 failing backend OMR tests | Only OMR-01 + OMR-05 instrumentation done locally. |
| D3 | **OTT quota policy** — count entitlements once (today) or actual monthly transfers? Meaning of quota 0 and negative input? | HUI-103, HUI-008, HUI-048 | Keep entitlement model, fix UI distinctions, reject ≤0 input. |
| D4 | **Promised receivers / audio** — Google Cast only vs Samsung Smart View/LG Screen Share/AirPlay; web/Electron casting; in-app volume UI; background audio | S-01, S-03, V-01, V-S02 | **S-01 decided 11 Dec:** **Decided 11 Dec 2026 (project lead):** phone→TV casting = Google Cast (Android TV / Google TV / Chromecast) + AirPlay from iPhone; Samsung (Tizen) and LG (webOS) use the SkillHour TV app (`client/tv/samsung`, `client/tv/lg`); non-smart TVs use a Chromecast/Google TV stick. No Miracast/screen-mirroring sender: OTT playback sets FLAG_SECURE, so mirrored video would be black. **Company 11 Dec:** HUI-103 counts actual downloads; casting for all brands from mobile **and the Windows app** (no website exists) — see TV_BRAND_SUPPORT.md; no background/lock-screen audio (stop when the app closes). **V-01 decided 11 Dec:** remote/phone hardware volume is enough; no on-screen volume control. |
| D5 | **`/tests` practice page** (backend endpoints missing) — remove or rebuild? | HUI-005 | Remove route + nav entries. |
| D6 | **Product facts** — intended default class capacity (40?), "100 % speed & accuracy" claim, iOS App Store URL | HUI-S06, HUI-S05, HUI-082 | Disclose default; neutral copy; hide iOS store link until URL given. |
| D7 | **Out-of-PDF findings** NEW-SEC-01…05, NEW-DEV-01, UI-01…15 | Their own fixes only | **Company approval.** Reported, not fixed. NEW-SEC-01/03/04 are urgent on the live system whatever the code decision. |
| D8 | **Tooling** — approve devDeps in §1; authorize Context7 + CodeRabbit (`/mcp`, `coderabbit auth login`); logged-in checks use the Atlas QA cluster `viswam-qa` (user's own org, empty, never the live database); the mock API is still needed for forced error/slow states | Phase gates, doc lookups | Without CodeRabbit auth the phase gate cannot run. |
| HW | Physical devices: iPhone + Android phone, Chromecast/Google TV, Samsung Tizen TV, LG webOS TV, Android TV | All `[DEVICE]` rows | Listed in Stage 3 sign-off checklist. |

## 5. Approval

- [ ] Plan approved as written
- [ ] New devDependencies in §1 approved
- [ ] HUI-006/007/008/048 pulled into the HUI-103 batch

**Company approval (outside the PDF — reported, not fixed until approved):**

- [ ] NEW-SEC-01…05 and NEW-DEV-01
- [ ] UI audit items UI-01…15, individually ([UI_FINDINGS_NOT_IN_PDF.md](UI_FINDINGS_NOT_IN_PDF.md))
