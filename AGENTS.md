# AGENTS.md — SkillHour / Viswam LMS V2

The persistent brain for this repo. Read this first, then `docs/APP_ARCHITECTURE.md`, then the row for your
ID in `docs/QA_FIX_TRACKER.md`. Keep it current: if you learn something non-obvious, add it here or to the
architecture doc in the same change.

## 1. What this is

One product (brand **SkillHour by Viswam Edutech**, package names `viswam-lms-*`) shipped on six surfaces from
four JavaScript packages plus a Python OMR engine:

| Surface | Package / entry | Stack |
|---|---|---|
| Web (Vercel) | `client/` → `src/main.tsx`, `src/App.tsx` | React 18, Vite 5, Wouter 3, TanStack Query 5, Tailwind + shadcn/Radix (`src/components/ui`) |
| Smart TV web (Samsung Tizen `.wgt`, LG webOS `.ipk`) | `client/src/tv/` (`TvApp.tsx`), built by `client/vite.tv.config.ts`, packaged by `client/tv/scripts/` | same React code, hash router, D-pad hooks in `src/tv/hooks` |
| Windows desktop | `viswam-desktop/electron/main.cjs` + `preload.cjs`; renderer = bundled `client` build | Electron 33, local express proxy to the API |
| Android / iOS / Android TV | `mobile/` → `app/_layout.tsx` (Expo Router), `app/{student,teacher,admin,super-admin,abacus}/` | Expo 57, React Native 0.86, React 19, `react-native-google-cast`, `expo-video`, `expo-audio` |
| API | `backend/index.js` (6 k lines; mounts routers in `backend/routes/`) | Node, Express 4, Mongoose 7 (MongoDB), BullMQ/ioredis (optional), S3-compatible storage, Bunny Stream for OTT |
| OMR scanner | `backend/omr/` (Python), spawned by `backend/services/omrScanService.js` / `omrWorker.js` via `backend/scripts/omr/omr_scanner.py` and `omr_worker.py` | Python 3.12, OpenCV, NumPy, Pillow |

Roles: `student`, `teacher`, `admin` (school admin), `super-admin` (platform operator) — enum in
`backend/models/User.js`. Abacus is a separate product line with its own portal/auth flow (`/api/abacus`,
`client/src/lib/abacus-*`, `mobile/app/abacus`).

## 2. Workspace facts (Linux copy)

- Working copy: `~/viswam-lms/Viswam-LMS--main`, extracted from `Viswam-LMS--main.zip` (Windows Desktop).
  The zip had **no `.git`**. A local repo was created on branch `v2-testing` with one baseline commit
  (`f59e67f`). Build artifacts (`*.apk`, `*.aab`, `*.exe`, `tmp/`, `.omr-test-deps/`, `mobile/release*`,
  `mobile/builds/`) are excluded via `.git/info/exclude` only — the repo's `.gitignore` is untouched.
- **Never push.** There is no remote. Never touch the Windows copy (another agent edited it on 2026-12-11).
- No `node_modules` shipped. Run `npm ci` per package. `.omr-test-deps/` holds Windows `.pyd`/`.dll` and is
  useless on Linux — use a venv from `backend/requirements.txt`.
- Treat `tmp/`, `output/`, `deliverables/`, `client/tv/www/` (generated), `*-typecheck-*.txt`, old build logs
  and the root `package-lock.json` (no matching package.json) as artifacts.
- OMR regression fixtures `backend/scripts/omr/_test_fixtures/` are **missing** (also noted in the audit).

## 3. Commands

| Dir | Install | Run | Check |
|---|---|---|---|
| `backend/` | `npm ci` | `npm run dev` (reads `backend/.env` → own Atlas QA cluster; company `.env.example` + env-writer scripts archived to `~/viswam-lms/company-env-archive-2026-12-11.zip`) | `npm test` (node:test, `tests/*.test.mjs`, no DB); ad-hoc `node scripts/test-*.mjs` need a DB. `npm run build` only echoes. Importing `index.js` connects Mongo and calls `listen` — extract handlers before unit-testing them. |
| `backend/` (OMR) | `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt` | `.venv/bin/python scripts/omr/omr_scanner.py <img> --mode process` | `.venv/bin/python -m pytest omr/tests` / `python -m unittest omr.tests.test_roll_grid` |
| `client/` | `npm ci` | `npm run dev` (web, :5173, `/api` proxied to :5000) · `npm run dev:tv` | `npm run check` (tsc; ~207 pre-existing errors — compare counts) · `node --test src/lib/*.test.ts` (Node 26 strips types) · `VITE_API_URL_PROD=https://… npm run build:tv` (refuses http) · `npm run build` · `npm run build:tv` · `npm run tv:verify` |
| `mobile/` | `npm ci` (runs `patch-package`) | `npm start` | `npx --no-install tsc --noEmit`; `node scripts/test-*.cjs`. Native builds need Android SDK / macOS; EAS builds are release operations — don't run them. |
| `viswam-desktop/` | `npm ci` | `npm start` | `npm test` (API-target rule); `npm run build:client`; `npm run test:ott-player` needs a display. |

Record the exact command and result for every check you claim (Stage 3 report quotes them).

## 4. Conventions that matter

**Web requests.** Three styles coexist — follow the file you are in:
1. `apiRequest()` / default `queryFn` in `client/src/lib/queryClient.ts` — throw on non-OK. Query defaults:
   `retry: false`, `staleTime: Infinity`, no refetch on focus → you must `invalidateQueries` / `refetch()`.
2. Feature helpers in `client/src/lib/**` calling `fetch(\`${API_BASE_URL}…\`)` with a bearer from
   `auth-utils.getAuthToken()`. **Many convert non-OK into `[]` / `null` / `0` — this is the root cause of the 63
   Phase-3 findings.**
3. `auth-fetch-interceptor.ts` wraps global `fetch`: 401 → one refresh (`auth-refresh.ts`) → retry, else
   redirect to `/signin`; `SESSION_SUPERSEDED` handled by `session-auth.ts`.

`API_BASE_URL` comes from `client/src/lib/api-config.ts` (dev → `VITE_API_URL` or `localhost:5000`; prod web →
same-origin `/api` via `vercel.json` rewrite; desktop → Electron proxy; TV → `VITE_API_URL_PROD`).

**Native requests.** `mobile/src/lib/api.ts` owns base URL, timeout (`fetchWithTimeout`), bearer, refresh and
auth-failure routing (`respondToAuthFailure`). Super-admin helpers use `saFetch` (`mobile/src/lib/super-admin/fetch.ts`),
which already returns `{ ok, status, data, message }` — keep that status through to the screen instead of
mapping to `[]`. `session-persistence.ts` separates network failure from auth rejection.

**Auth & roles.** JWT bearer stored client-side (`auth-utils.ts`, SecureStore on native). Backend checks:
`backend/middleware/auth.js` (`verifyToken` + session-superseded check, `verifySuperAdmin`, `authorizeRoles`,
school scoping in `schoolAdminScope.js`, product scoping in `studentProductAccess.js`, OMR in
`omrSchoolAccess.js`). `backend/index.js` also defines its own inline `requireAuth`/`requireAdmin` (no session
check). **Client route guards barely exist**: `StudentProfileGate` only handles student profile completion;
staff pages (`/super-admin`, `/admin`, `/teacher`) are gated by `RoleRouteGate` (HUI-012), which trusts only a fresh
`/api/auth/me` (`verifyAuthSession` in `auth-session.ts`). Backend authorization is still the real barrier — always
enforce on the server.

**State.** TanStack Query for some screens, `useState` + `useEffect` fetch for most. Local persistence:
`localStorage` (web), IndexedDB (`client/src/tv/lib/tv-offline-store.ts`), AsyncStorage/SecureStore + file
system index (`mobile/src/lib/ott-offline.ts`).

**UI kits.** Web: shadcn/Radix in `client/src/components/ui`, toasts via `@/hooks/use-toast`. Native:
`mobile/src/design-system` (`DsEmptyState`, `DsButton`, …). Reuse these — do not add a UI library.

## 5. Engineering rules (non-negotiable for QA remediation)

1. **No fake data.** Never render mock subjects/classes/teachers/users, sample rows or invented numbers when
   a request fails. Delete fabricated fallbacks; don't move them.
2. **Four-state contract for every remote read:** `loading` → `error` (message + **Retry**) → `confirmed
   empty` (only after a successful 2xx with zero items) → `data`. A failed or non-OK read must never render
   "No X yet", `0`, `0%` or hide a section silently.
3. **Fix at the shared helper**, then update every caller (`git grep -w <helper>`), not just the audited one.
   Changing a helper's failure contract is a caller-wide change — list callers in the tracker row.
4. **No silent catches.** A `catch {}` must either rethrow, set an error state the UI shows, or carry a
   one-line comment explaining why ignoring is correct.
5. **Server-side authority.** Roles, identity, ownership and quota are decided by the backend. Client gates are
   UX only.
6. **HTTPS in production.** No `http://` API origin in any production config or build; plain HTTP only for
   `localhost` / private LAN in dev. Until the real domain exists (B1) production origins use the placeholder
   `https://api.your-domain.com` — replace it everywhere at once (`git grep api.your-domain.com`).
7. **Keep shapes stable.** Preserve response shapes/status codes consumed by web, TV, desktop and mobile.
8. **Minimal diffs, no new dependencies** unless the plan names them and you approved them.
9. **Every phase:** typecheck/build the touched packages, run the phase's tests, CodeRabbit review on the
   diff, fix valid findings, then commit locally with the IDs in the message. Update the tracker row
   (status, CodeRabbit result, screenshot path) in the same commit.
10. **Evidence or it didn't happen.** `[DEVICE]`/`[STAGING]` items are never marked Done from local work.

## 6. Memory files (Elephant-Goldfish)

| File | Holds |
|---|---|
| `AGENTS.md` | this guide (stable rules + commands) |
| `docs/APP_ARCHITECTURE.md` | how each module works end-to-end |
| `docs/REQUIREMENTS_MAP.md` | every audit ID → files, current functions, data flow |
| `docs/QA_MASTER_PLAN.md` | phased plan, decisions, blockers, approval gates |
| `docs/QA_FIX_TRACKER.md` | one row per ID — the live status board |
| `docs/UI_AUDIT_REPORT.md` | read-only UI findings awaiting approval |
| `docs/UI_FINDINGS_NOT_IN_PDF.md` + `.pdf` | send-ready report of the 14 UI findings not in the audit PDF (rebuild: `tools/qa/make_ui_evidence.py`, `tools/qa/build_ui_report_pdf.py`) |
| `docs/PROOF_OF_WORK_REPORT.md` + `docs/screenshots/` | Stage 3 evidence |
| `tools/qa/` | audit text + parsers that produced the tracker/map (tracker is hand-maintained now; generator will not overwrite it) |

## 7. Tooling notes for agents

- Browser evidence: use gstack `/browse` (user rule); do **not** use claude-in-chrome. No Playwright MCP is
  connected in this environment.
- `grep` in this shell is a wrapper that honours ignore files; use `git grep` or `command grep` for exact searches.
- Context7 and CodeRabbit MCP need `/mcp` authorization; the CodeRabbit CLI is at `~/.local/bin/coderabbit`.
- Don't send requests to production (`68.183.90.4`, Vercel app). Local only.
- Start the API with `npm start` / `node index.js`. The old partial entry point `server.js` (super-admin, admin and abacus routes only; it caused the withdrawn F-8) was removed on 12 Dec (N-3).
- Second QA school (12 Dec): **Srichatibay** (code SRICHATIBAY, admin `srichatibay`), Maths G6 / Science G7 / Abacus L1, 10 teachers `sri_teacher1-10`, 10 students `sri_student1-10`, OTT stream mode, videos "Sheru Bhai" + "Science intro video" from the user's Bunny test library. Logins: `QA_SRI_*` in `~/viswam-lms/qa-logins.env`. Abacus assignments must use product code `ABACUS`, not `ABACUS_LEVEL1` (bug N-1).
- Database: MongoDB **Atlas** QA cluster `viswam-qa` (project "Viswam LMS QA" in the user's own org, M0 Mumbai, user
  `viswam_qa_app` = readWrite on `viswam_qa` only, access list = this machine's IP), via `backend/.env` (gitignored).
  No company data is copied (user's call). Accounts were created 2026-12-11 through the app's own API, not seeds:
  super-admin `viswamott-2026` (startup creates it; password then set to the user's), school admin `viswam` +
  "Viswam QA School" (code VISWAMQA, ABACUS classes 1–5) via `POST /api/super-admin/admins`, teacher `prasanna`
  via `POST /api/super-admin/teachers` (only super-admins may create teachers). `npm run seed:all` is broken
  (NEW-DEV-01). Free-tier Atlas access list is per IP: mobile-data IP changes → add the new IP in Atlas. Use a **QA copy**, never the
  live database: every backend start drops/creates indexes, runs `updateMany`, creates the super-admin only when `SUPER_ADMIN_BOOTSTRAP_PASSWORD` is set (no built-in password; `JWT_SECRET` and `SESSION_SECRET` are required or the server exits) and
  repairs Abacus logins (`backend/index.js:228-259`). QA logins live in `~/viswam-lms/qa-logins.env` (outside git, 0600).
