# Proof of work: SkillHour consolidated QA audit fixes

Repo `Viswam-LMS--main`, branch `v2-testing`. Work done 11–12 Dec 2026, **local only**: no remote, nothing pushed, nothing deployed.
Source: `SkillHour_Consolidated_QA_Audit_Report.pdf`. Every audit item is a row in [QA_FIX_TRACKER.md](QA_FIX_TRACKER.md). Each row's last column says what was done and how it was checked.

**In short:** 123 of the 132 audit items are fixed in code and 2 more are partly fixed. They were checked with builds, automated tests, a re-scan of 31 real answer sheets and a short browser test. 71 of the fixes still need a check on a real phone, TV or Windows PC. Testing also turned up one serious bug that is not in the audit: the web Admin → Viswam OTT page crashed. It was fixed with approval on 12 Dec (F-1).

## What you need to do

1. ~~Approve the F-1 fix~~ (done 12 Dec, section 5).
2. **Approve or edit the F-4 wording** (the "100% speed and accuracy" claim on the web Abacus page). Product sign-off is also needed for HUI-S05, the same claim on the phone.
3. **Assign the device checks:** the 71 rows in section 6, plus 3 approved extras.
4. **Provide OMR photos:** 3–5 photos of one filled sheet, with its answer key and roll number (OMR-02), and the "B2" photo set (OMR-05 speed work, plus the 2 missing test images).
5. **Approve or decline the new findings F-2, F-3, F-5, F-6, F-7** (section 5) and the 13 open UI findings in `UI_FINDINGS_NOT_IN_PDF.md` (11 Dec). Nothing outside the audit is fixed without your OK.
6. ~~Check the QA teacher account (F-8)~~ **Withdrawn 12 Dec:** not a bug. The captures ran on the old `backend/server.js`, which has no teacher or student routes; on the real backend (`npm start`) teachers sign in fine. See `docs/QA_STATUS_AND_SECURITY_2026-12-12.md`.
7. Optional: run `coderabbit auth login` so the rows marked "CodeRabbit pending" can be reviewed.

### ID key

| Prefix | Area |
|---|---|
| HUI | App screens: error handling, misleading numbers, suspected issues (HUI-S = "suspected", had to be confirmed first) |
| OMR | Scanning paper answer sheets with the phone camera |
| C-, S- | Casting videos to a TV (S-03 = from the Windows app) |
| V-, V-S | Volume and audio |
| AUD | TV remote (D-pad) navigation |
| APX | Appendix items the audit marked "reviewed" with no note |
| NEW- | Found by us, outside the PDF. Fixed only with approval. |

## 1. Result

| Outcome | Rows | IDs |
|---|---:|---|
| Fixed in code (local commit) | 123 | everything not listed below |
| Partly fixed | 2 | OMR-03 (roll-number checks fixed; same-sheet re-test needs photos), OMR-04 (confidence no longer flat; not yet calibrated against an answer key) |
| Decided, no code change (company answer) | 2 | V-01, V-S03: the phone's or TV remote's own volume buttons are enough |
| Blocked: needs photos | 2 | OMR-02, OMR-05 |
| Could not reproduce from the code; no change made | 2 | HUI-084, HUI-S03 (the tracker row gives the file:line evidence) |
| Reviewed, no defect | 1 | APX-03 |
| **Total** | **132** | |

Of the 125 fixed or partly fixed rows, **54 are fully done today**. The other **71** also need a check on a real device (section 6).

## 2. How it was checked

| Check | Result | What it proves |
|---|---|---|
| Phone app typecheck (`mobile: npx tsc --noEmit`) | 0 errors | Every phone change compiles |
| Web app typecheck (`client: npx tsc --noEmit`) | The web app already had 205 type errors. These changes added none; 2 went away with deleted code and 3 with the F-1 fix (now 200). Compared line by line with the list saved before. | No new type errors |
| Web production build (`vite build`) | built | The web app bundles |
| Backend tests (`npm test`) | 16 / 16 pass, 3 new for HUI-008 | Quota validation, roll matching, download ledger, sign-up role, CSV templates |
| OMR engine tests (`pytest omr/tests`) | 72 pass, 2 fail | The 2 failures need test photos that are not in the repo (`sheet_arjun_42.jpg`, `sheet_yashodha_49.jpg`) |
| OMR on 31 real answer sheets | **All 31 still scan, each with a complete roll number. Answer accuracy was not measured: there is no answer key for these sheets.** Confidence now ranges 0.70–0.95 (the audit saw 0.78 on every sheet). 25 sheets send at least one question to teacher review (24 for answers with more than one bubble filled). Median 5.2 s, max 7.4 s per sheet on this PC. | The scanner still works after the fixes. Confidence now tells sheets apart. |
| Casting: phone discovery and offline-cast scripts | pass (one test needed a fix, section 5) | Cast permissions, discovery, serving downloaded videos to the TV |
| Casting: link expiry (web and phone `node --test`) | 2 / 2 and 2 / 2 | The right video URL goes to the TV and is refreshed before it expires |
| Windows app tests (`viswam-desktop: npm test`) | 14 / 14 | Cast sender and app helpers |
| Windows app main process (`node --check electron/main.cjs`) | ok | The HUI-S02 window-size change parses |
| Browser test with the server switched off | below | The new error messages appear in a real browser |

### Browser test (12 Dec)

We signed in with the QA test accounts on the QA database, switched the backend off, then moved between screens inside the app. Screenshots: [screenshots/smoke-2026-12-12](screenshots/smoke-2026-12-12/).

| Screen | With the server off it shows | Rows |
|---|---|---|
| Any page, full reload | "We couldn't confirm your sign-in. Check your connection and try again." + Retry | sign-in check |
| Admin → Learning Paths | "Couldn't load learning paths" + Retry | HUI-028 |
| Admin → Teachers | "Couldn't load teachers" + Retry | HUI-051 / 052 |
| Super admin top bar | no dead search box or bell; pinch zoom allowed | HUI-057, HUI-023 |

The test found one leftover in a fixed row: Learning Paths still showed "0 classes · 0 subjects · 0 items" next to the error. That is now fixed.

**Coverage:** about 6 screens were run in the browser on 11–12 Dec; the before/after screenshot pass in section 8 then covered 15 website screens and 5 Windows-app checks. All other rows were checked with typechecks, tests and code reading, not by opening the screen. The QA super-admin account only has the Dashboard and Settings modules, so super-admin screens such as Paths, OTT access and Calendar could not be opened.

## 3. What changed, in plain words

- When data fails to load, screens now show an error with a Retry button instead of an empty list or a zero. "Nothing here yet" only appears when the load really worked.
- Success and error messages get their colour from what actually happened, not from words in the text.
- XP, coins, levels and badges come only from the server. The app no longer makes up numbers. A subject's progress shows nothing when unknown instead of a false 0%.
- The server rejects a school download quota of 0 GB or less (a per-student default of 0 still means "no per-student limit").

### For engineers

- Data helpers throw an HttpError (`loadFailed`). Screens render `<LoadError>` (web) or `<LoadErrorView>` (phone) with `role="alert"` and Retry. Background refreshes keep the last good data. react-query screens gate on `isError && data === undefined`.
- Shared helpers with many callers got an opt-in `strict` flag instead of changing every caller (`fetchTeacherLearningPaths` on web and phone, `fetchProducts` on web (HUI-029) and phone super admin). Each one is marked with a code comment.
- Quota validation: `validateOttQuotaLimits` in `backend/services/ottDownloadService.js`, called from `curriculumHubController.js`, tested in `backend/tests/ottQuotaLimits.test.mjs`.

## 4. Rules kept

- No requests to production (68.183.90.4 or the Vercel site). The local backend used the user's own QA database `viswam-qa`.
- No company `.env`, no company Bunny account, no leaked Atlas URIs. QA logins were read by the shell from `~/viswam-lms/qa-logins.env` and never printed.
- No new dependencies. Nothing pushed. The Windows copy of the repo and the Desktop report folder were not touched. Only processes started for this work were stopped.
- `tmp/omr-real-photos` (real student names) stays out of git.
- With your OK on 12 Dec: this PC's new network address (157.35.72.41) was added to the QA database's Atlas access list, and the Electron runtime (v33.4.11, checksum verified against the npm package) was downloaded to run the Windows app. The app's own Google Fonts and Google Analytics tags loaded during the runs, as they do for any user.

## 5. Found during testing, outside the audit

| # | Severity | Finding | Evidence | Fix |
|---|---|---|---|---|
| F-1 | **Serious, fixed 12 Dec (approved)** | **Admin → Viswam OTT on the web crashed to a blank page for everyone, with or without the server.** The bug was already in the code we received. | `client/src/components/admin/admin-eduott.tsx:317` and `:363` used `videos`, which was never declared (`ReferenceError: videos is not defined`). The typecheck already listed it (`TS2552`). Reproduced in the browser 12 Dec. | Now uses `rawVideos` (line 169), which has the `_id`, `classNumber`, `subjectName` and `productCode` the code reads. The page renders again with no errors ([screenshot](screenshots/smoke-2026-12-12/admin-viswam-ott-fixed.png)); web type errors 203 → 200. The changed line runs only when saving a video in the Windows app, which was not exercised (the QA database has no OTT videos). |
| F-2 | Medium | Web admin Calendar does not show a load failure on the page. A toast pops up, but the page then shows "No events or exams scheduled this month" on first load, and after a month change it keeps showing the previous month's events. | `client/src/components/admin/admin-calendar.tsx:83-89`: the catch shows a toast and never clears or replaces `events`. | **Fixed 12 Dec:** error card with Retry, previous month cleared while loading. Checked in a browser on desktop and phone width. |
| F-3 | Medium | The web app has no top-level error boundary, so any crash (like F-1) or failed page download blanks the whole page. | React's own console message: "Consider adding an error boundary to your tree". | **Fixed 12 Dec:** `AppErrorBoundary` around all pages shows "This page couldn't be shown" with Reload; opening another page clears it. |
| F-4 | Low (product) | The web Abacus About page still claims "100% speed and accuracy". | `client/src/components/abacus/AbacusAboutContent.tsx:189`. The phone copy was changed under HUI-S05. | **Fixed 12 Dec (your OK):** now "Builds speed and accuracy through practice.", same as the phone. |
| F-5 | Low (a11y) | Dialogs without a title cause screen-reader warnings. | Radix console: "`DialogContent` requires a `DialogTitle`". | **Fixed 12 Dec:** hidden titles on the 3 slide-out menus and 2 "Preparing video preview" dialogs. The OTT/media players already had one via `PlayerChrome`. |
| F-6 | Medium | Web super admin → **School Management** list shows "No Schools Found" and 0 / 0 / 0 when the school list fails to load (no audit row covers this desktop-web screen; the phone/narrow version is HUI-044, fixed). | `client/src/components/admin/AdminManagement.tsx`; [screenshot](screenshots/proof-2026-12-12/F-6_superadmin-school-management.png) (identical before and after). | **Fixed 12 Dec:** "Couldn't load schools" with Retry instead of "No Schools Found" and 0 / 0 / 0. Checked in a browser. |
| F-7 | Medium | When the **product list** fails, product pickers look empty: web Content studio shows only "Choose a product…", Windows-app Paths says "No products. Create a product…". Cause: 15 callers of web `fetchProducts` still read a failure as "no products"; HUI-029 switched only Learning periods. | `client/src/lib/products.ts` callers; [screenshot](screenshots/proof-2026-12-12/F-7_superadmin-content-studio.png). | **Fixed 12 Dec:** `strict: true` and an error card on the 9 super-admin screens (School Management, Content studio, Learning paths, Viswam OTT web and Windows app, Paths, Products, Exams, OMR); all checked in a browser with the product list failing. Not changed: 5 school-admin/teacher screens call this super-admin-only route and always get 403 (separate bug); **fixed 12 Dec:** they now read their own products (school admin: `/api/admin/products/workspace`, teacher: `/api/teacher/product-scope`), so product names show and a failure shows an error card. Checked in a browser as the Srichatibay admin and sri_teacher10: no more 403s. The school workspace uses the super-admin list only as a fallback. |
| F-8 | **Withdrawn 12 Dec** | ~~The QA teacher account signs in but `/api/auth/me` returns 401.~~ Cause found: the test backend was started from the old `backend/server.js`, which mounts no teacher routes. On `index.js` (`npm start`) the same account works. Original note: the QA **teacher** account `prasanna` signs in (HTTP 200) but the next check, `/api/auth/me`, returns 401, so the app returns to the sign-in page. School admin and super admin work. Not investigated: could be account data or a real teacher-login bug. | Seen 12 Dec in the browser (login 200 → me 401 → refresh 200 → me 401). | Needs a look before teacher screens can be tested. |
| F-9 | Medium (cost) | The OTT catalog **bin button only hides a video** (`isActive: false`). The Bunny Stream copy and the uploaded file stay, so deleted videos keep using Bunny storage and server disk. | `deleteChannelContentHandler` in `backend/controllers/curriculumHubController.js`; seen 12 Dec when cleaning up the upload test. | **Fixed 12 Dec (your decision: delete for real):** the bin deletes the Bunny Stream video and the uploaded file (Spaces object when used); copies another video still uses are kept; the record stays hidden because periods, progress, downloads and watch history point at it. Tested on a throwaway upload in your Bunny test library: file gone, Bunny 404, Sheru Bhai untouched. |

One existing test could not run at all and was repaired. `mobile/scripts/test-offline-cast.cjs` did not mock `react-native-google-cast`, so plain Node crashed loading the real package. A mock was added, and the checks it runs are unchanged.

## 6. Device checks still needed

These fixed rows are tagged `[DEVICE]` in the tracker. Each row's verification column says which device (phone, Android TV / Fire TV, Chromecast, Samsung/LG TV, Windows PC) and what to look at.

**71 rows:** AUD-01–05, C-01–03, S-01–03, V-S01, V-S02, OMR-01, OMR-03, APX-02, HUI-006–008, 010, 016, 019, 021, 024, 025, 029, 037–042, 044, 048, 049, 051, 053–056, 060, 061, 071, 073, 078, 079, 081–083, 086–103, S04–S07.

Also check NEW-MOB-01, NEW-MOB-02 and NEW-MOB-03 on a phone. These were outside the PDF but fixed with the user's approval.

## 7. Commits

65 local commits since the supplied snapshot (`git log --reverse f59e67f..HEAD`). From the error-handling phase onward:

| Commit | What |
|---|---|
| `7b97338` … `db5ca7e` | Last batches of the error-handling phase (all 63 of its rows done by `db5ca7e`) |
| `1c7804d` | Review follow-ups |
| `ab7ffe8` | HUI-082/075/048/038/S04/093/089 (084 could not be reproduced) |
| `1037cc9` | HUI-007/016/083/045/046/047 |
| `5f89da9` | HUI-008/102/094/057/023 |
| `19d748f` | HUI-090/101, S01/S02/S05/S06/S07 (S03 could not be reproduced) |
| `c2defb2` | APX-01/02 (APX-03 no defect) |
| `10d42fd` | Offline-cast test fix |
| `141329c` and later | Learning Paths counts hidden on error; this report; browser-test screenshots; F-1 Viswam OTT crash fix; screenshot-pass leftovers (HUI-004, 011, 029, 039, 040) and the before/after images |

## 8. Screenshot proof: before and after (12 Dec)

Each image shows the **original code** (snapshot `f59e67f`) on the left and the **fixed code** (`v2-testing`) on the right. Both versions ran side by side on this PC against the same QA database. Images are in [screenshots/proof-2026-12-12](screenshots/proof-2026-12-12/); the single raw screenshots are in its `raw/` folder.

> **Why the screenshots show "HTTP 500".** The server was not broken. The audit's main complaint (63 rows) is that when the server fails, the app hides it: it shows "0", "No schools yet" or invented data instead of saying something went wrong. To prove the fix, a failure has to happen on purpose. So for each screenshot a small local relay answered the app's data requests with **HTTP 500** ("server error"), the same for the original and the fixed code. The original code then shows false zeros or empty lists; the fixed code shows a centred card: "Couldn't load …", the line "Something went wrong on our side. Please try again in a few minutes." and a **Retry** button. (Screenshots re-captured 12 Dec after the error card was restyled; HTTP codes are no longer shown to users. When the request never reaches the server, the line reads "Check your connection and try again." instead.) With the server working normally, both versions show the same real data (see the F-1, HUI-057 and upload pictures, taken with the server working).

**Drill-down screens (added 12 Dec, later).** For screens inside a chosen school, program or folder, the list was opened with the server working and the failure was switched on just before the click, or only one request was made to fail (named under each image).

**How they were made.** A Playwright script (the Playwright library; no Playwright MCP server is connected here) signs in with the QA accounts, opens each screen, and saves the page. To show what users see in an outage, every data request except sign-in is answered with **HTTP 500**, the same way for both versions. In the browser the script answers those requests itself; for the Windows app a small local relay sits between the app and the backend. Two limits:
- The QA super-admin account only has the Dashboard and Settings modules, so for these screenshots the browser was told the account is the platform owner, to unlock the menus. The server still applied its real permission checks; with every data request failing, this changes nothing on the left or right.
- The Windows app was run as the **Linux build of the same Electron app** under WSL (same code, same window logic). It is not the Windows `.exe`; the real Windows check stays in section 6.

### Website (school admin and super admin)

| Row | Screen | Before (original) | After (fixed) |
|---|---|---|---|
| [F-1](screenshots/proof-2026-12-12/F-1_admin-viswam-ott.png) | School admin → Viswam OTT, server **working** | Page crashes (`videos is not defined`). In development you see the red error overlay; in production the page is blank. | Page works: quota, usage and the video library load. |
| [HUI-003](screenshots/proof-2026-12-12/HUI-003_admin-classes.png) | School admin → Classes | Page crashes (`Cannot read properties of undefined (reading 'replace')`). | "Couldn't load classes" + Retry. |
| [HUI-004](screenshots/proof-2026-12-12/HUI-004_admin-teachers.png) | School admin → Teachers | **Invented teachers** ("Dr. Sarah Johnson", "Prof. Michael Brown", phone numbers, degrees) and counts 2 / 2 / 3. | "Couldn't load teachers" + Retry, no counts. |
| [HUI-009](screenshots/proof-2026-12-12/HUI-009_admin-home.png) | School admin → Home | No sign of a problem; the program poster spills over the page. | "Couldn't load your licensed programs" + Retry. |
| [HUI-028](screenshots/proof-2026-12-12/HUI-028_admin-learning-paths.png) | School admin → Learning Paths | "0 classes · 0 subjects · 0 items" and "No learning content yet". | "Couldn't load learning paths" + Retry. |
| [HUI-029](screenshots/proof-2026-12-12/HUI-029_admin-periods.png) | School admin → Periods | "No periods configured". | "Couldn't load periods" + Retry. |
| [HUI-048](screenshots/proof-2026-12-12/HUI-048_admin-ott-usage.png) | School admin → Viswam OTT, server failing | Page crashes (F-1), so the quota card is never seen. | "Quota data unavailable", "Usage data unavailable" and an analytics error with Retry. |
| [HUI-011](screenshots/proof-2026-12-12/HUI-011_superadmin-dashboard.png) | Super admin → Dashboard | Students 0, School admins 0, Pass rate 0 %, Active learners 0 (0 %). | Error banner + Retry; every figure shows "—". |
| [HUI-057](screenshots/proof-2026-12-12/HUI-057_superadmin-topbar.png) | Super admin top bar, server working | Search box and bell that do nothing. | Both removed. |
| [HUI-062](screenshots/proof-2026-12-12/HUI-062_superadmin-viswam-ott.png) | Super admin → Viswam OTT Studio | Upload form as if nothing were wrong. | "Couldn't load videos and schools" + Retry. |
| [HUI-006](screenshots/proof-2026-12-12/HUI-006_superadmin-ott-access.png) | Super admin → OTT school access | "No schools with OTT access yet." | "Couldn't load schools" + Retry. |
| [HUI-029](screenshots/proof-2026-12-12/HUI-029_superadmin-periods.png) | Super admin → Learning periods | Empty product picker and "Select a product". | "Couldn't load products" + Retry. |
| [HUI-053](screenshots/proof-2026-12-12/HUI-053_superadmin-daily-dose.png) | Super admin → Daily Dose | "Next 15 days: No entries yet." | "Couldn't load Daily Dose entries" + Retry. |
| [HUI-054](screenshots/proof-2026-12-12/HUI-054_superadmin-banners.png) | Super admin → Home banners | Banner list silently missing. | "Couldn't load banners" + Retry. |
| [HUI-080](screenshots/proof-2026-12-12/HUI-080_superadmin-analytics.png) | Super admin → Analytics | School admins 0, Students 0, Teachers 0, Assets 0, "No schools registered yet." | Two errors with Retry; figures show "—". |

### Windows app (viswam-desktop)

| Row | Screen | Before (original) | After (fixed) |
|---|---|---|---|
| HUI-S02 | Window size on a screen 1366 × 768 (usable height 768 px) | Window opens **1366 × 900**, taller than the screen, so its bottom is cut off (compare the image heights below). | Window opens **1365 × 767** and fits. |
| [HUI-039](screenshots/proof-2026-12-12/WIN-HUI-039_admin-teachers.png) | School admin → Teachers | "No teachers yet. Ask your platform administrator…" with 0 / 0 / 0. | "Couldn't load teachers" + Retry, counts hidden. |
| [HUI-040](screenshots/proof-2026-12-12/WIN-HUI-040_admin-programs.png) | School admin → My Programs | "0 Programs · Ready" and "No products licensed for your school yet." | "Couldn't load learning paths" + Retry; figures show "—". |
| [HUI-044](screenshots/proof-2026-12-12/WIN-HUI-044_superadmin-schools.png) | Super admin → School Management | "No schools yet. Add your first school." | "Couldn't load schools" + Retry. |
| [HUI-042](screenshots/proof-2026-12-12/WIN-HUI-042_admin-home.png) | School admin → Home, failing from sign-in (no saved copy) | No sign of a problem. | "Couldn't load your licensed programs" + Retry. The Abacus card stays on both sides: it comes from the school record, not the failed request. |
| [HUI-010](screenshots/proof-2026-12-12/WIN-HUI-010_superadmin-school-workspace.png) | Super admin → School Management → open a school (fails once opened) | Students 0, Teachers 0, "No classes yet." | Counts "—", "Couldn't load classes" + Retry, no empty-list text. |
| [HUI-043](screenshots/proof-2026-12-12/WIN-HUI-043_superadmin-usage-school.png) | Super admin → Usage → a school; only the watch log fails | Watch log: "No watch progress recorded." | Watch log: "Couldn't load the watch log" + Retry. Export refuses to run without it. |
| [HUI-071](screenshots/proof-2026-12-12/WIN-HUI-071_superadmin-paths-folders.png) | Super admin → Paths → a program; only the folder list fails | "No folders yet. Tap Add folder…" | "Couldn't load folders" + Retry. |
| [HUI-072](screenshots/proof-2026-12-12/WIN-HUI-072_superadmin-paths-topic.png) | Super admin → Paths → Mathematics Workbook → folder "Chapter 1 — Numbers"; only the video catalog fails | Topic order: "No content in this topic yet. Import from Viswam OTT or Content Studio above." | Topic order: "Couldn't load the content catalog" + Retry. |
| [APX-01](screenshots/proof-2026-12-12/WIN-APX-01_superadmin-ott.png) | Super admin → OTT → School access | Empty school list. | "Couldn't load schools" + Retry. |

### Upload test: Windows app → Super admin → OTT → Upload (12 Dec)

A working upload, server healthy (no simulated failure), with a generated 10-second test-pattern video (`qa-test-upload.mp4`, 3.2 MB, no real content). Screenshots in [screenshots/proof-2026-12-12/upload](screenshots/proof-2026-12-12/upload/).

| Step | What happened | Evidence |
|---|---|---|
| 1 | Chose **Abacus Level 1 Book**; the app filled Category *Star Juniors* and Level *SJ1* itself. Typed chapter and title, picked the file. | `1-form-filled.png` |
| 2 | **Upload video**: sent in 2 chunks to the local backend, both HTTP 200, then "complete" HTTP 200. | `2-file-uploaded.png` |
| 3 | **Save to OTT catalog**: HTTP 201. "Video saved to OTT catalog … Cloud streaming setup continues in the background." | `3-saved.png` |
| 4 | Backend handed the file to **your own Bunny Stream test library**: log line `[OTT_PROVISION] Bunny Stream ok`; the record got a stream video ID. | backend log |
| 5 | Catalog (filter Abacus) shows the video: "Star Juniors · SJ1 · ABACUS_LEVEL1 · 720p · **Stream ready** · download pending". | `5-catalog-published.png` |

**Could not save for the other three programs.** Mathematics Workbook, Science Textbook and English Reader in the QA database have no classes or subjects set (`catalogClassNumbers: []`, `catalogSubjects: []`), so the form shows no class choice and Save answers "Upload video and fill title and class" (`3-save-math-blocked.png` was not kept; the message is quoted here). That is QA data, not a code defect: a real program with classes set gets class and subject choices.

**Cleaned up 12 Dec (your OK):** the test video was removed with the app's own delete (HTTP 200, gone from the catalog), deleted from your Bunny test library through Bunny's API (HTTP 200; a later lookup returns 404), and the 3 uploaded copies on this PC (`backend/uploads/content`, git-ignored) were removed after a byte-for-byte check against the test file. The database record stays, marked inactive, which is what the app's delete does (F-9). Playback was not tested.

### Fixed rows with no screenshot here, and why

- **HUI-041** (Windows app Downloads): the server is only asked about videos already saved on the device; this PC has none.
- **HUI-059** (website Content studio curriculum): the product picker is empty when products fail (F-7), so the curriculum step is never reached in a failure capture.
- **HUI-S02** (window size): visible in every Windows-app image: the original window (1366 × 900) is taller than the fixed one (1365 × 767) on a 768 px screen. **HUI-018** (HTTPS-only API) is not a screen; `npm test` in `viswam-desktop` proves it (14/14 pass).
- **Found while capturing HUI-010:** the Windows-app school workspace still said "No classes yet" with no error when its lists failed (the first fix covered only the counts). Fixed in the same row: the `school-workspace-api.ts` list helpers now throw on failure (one caller) and the workspace shows the error with Retry.
- **Teacher screens** (HUI-019, 060, 061, 063–065): not captured yet. The sign-in problem behind this was the test setup (F-8, withdrawn); teacher accounts now work and the new school Srichatibay has 10 teachers to capture with.
- **Phone and TV screens**: not part of this capture; see section 6.

### Screenshot gallery

Left = original code, right = fixed code. The tables above say what to look for in each.

#### Website

**F-1 — School admin → Viswam OTT**

![F-1_admin-viswam-ott](screenshots/proof-2026-12-12/F-1_admin-viswam-ott.png)

**HUI-003 — School admin → Classes**

![HUI-003_admin-classes](screenshots/proof-2026-12-12/HUI-003_admin-classes.png)

**HUI-004 — School admin → Teachers**

![HUI-004_admin-teachers](screenshots/proof-2026-12-12/HUI-004_admin-teachers.png)

**HUI-009 — School admin → Home**

![HUI-009_admin-home](screenshots/proof-2026-12-12/HUI-009_admin-home.png)

**HUI-028 — School admin → Learning Paths**

![HUI-028_admin-learning-paths](screenshots/proof-2026-12-12/HUI-028_admin-learning-paths.png)

**HUI-029 — School admin → Periods**

![HUI-029_admin-periods](screenshots/proof-2026-12-12/HUI-029_admin-periods.png)

**HUI-048 — School admin → Viswam OTT quota card**

![HUI-048_admin-ott-usage](screenshots/proof-2026-12-12/HUI-048_admin-ott-usage.png)

**HUI-011 — Super admin → Dashboard**

![HUI-011_superadmin-dashboard](screenshots/proof-2026-12-12/HUI-011_superadmin-dashboard.png)

**HUI-057 — Super admin top bar**

![HUI-057_superadmin-topbar](screenshots/proof-2026-12-12/HUI-057_superadmin-topbar.png)

**HUI-062 — Super admin → Viswam OTT Studio**

![HUI-062_superadmin-viswam-ott](screenshots/proof-2026-12-12/HUI-062_superadmin-viswam-ott.png)

**HUI-006 — Super admin → OTT school access**

![HUI-006_superadmin-ott-access](screenshots/proof-2026-12-12/HUI-006_superadmin-ott-access.png)

**HUI-029 — Super admin → Learning periods**

![HUI-029_superadmin-periods](screenshots/proof-2026-12-12/HUI-029_superadmin-periods.png)

**HUI-053 — Super admin → Daily Dose**

![HUI-053_superadmin-daily-dose](screenshots/proof-2026-12-12/HUI-053_superadmin-daily-dose.png)

**HUI-054 — Super admin → Home banners**

![HUI-054_superadmin-banners](screenshots/proof-2026-12-12/HUI-054_superadmin-banners.png)

**HUI-080 — Super admin → Analytics**

![HUI-080_superadmin-analytics](screenshots/proof-2026-12-12/HUI-080_superadmin-analytics.png)

#### Windows app

**HUI-039 — Windows app · School admin → Teachers**

![WIN-HUI-039_admin-teachers](screenshots/proof-2026-12-12/WIN-HUI-039_admin-teachers.png)

**HUI-040 — Windows app · School admin → My Programs**

![WIN-HUI-040_admin-programs](screenshots/proof-2026-12-12/WIN-HUI-040_admin-programs.png)

**HUI-044 — Windows app · Super admin → School Management**

![WIN-HUI-044_superadmin-schools](screenshots/proof-2026-12-12/WIN-HUI-044_superadmin-schools.png)

**HUI-042 — Windows app · School admin → Home (failing from sign-in, no saved copy)**

![WIN-HUI-042_admin-home](screenshots/proof-2026-12-12/WIN-HUI-042_admin-home.png)

**HUI-010 — Windows app · Super admin → School Management → Viswam QA School**

![WIN-HUI-010_superadmin-school-workspace](screenshots/proof-2026-12-12/WIN-HUI-010_superadmin-school-workspace.png)

**HUI-043 — Windows app · Super admin → Usage → Viswam QA School (only the watch log fails)**

![WIN-HUI-043_superadmin-usage-school](screenshots/proof-2026-12-12/WIN-HUI-043_superadmin-usage-school.png)

**HUI-071 — Windows app · Super admin → Paths → Abacus Level 1 Book (only the folder list fails)**

![WIN-HUI-071_superadmin-paths-folders](screenshots/proof-2026-12-12/WIN-HUI-071_superadmin-paths-folders.png)

**HUI-072 — Windows app · Super admin → Paths → Mathematics Workbook → "Chapter 1 — Numbers" (only the video catalog fails)**

![WIN-HUI-072_superadmin-paths-topic](screenshots/proof-2026-12-12/WIN-HUI-072_superadmin-paths-topic.png)

**APX-01 — Windows app · Super admin → OTT → School access**

![WIN-APX-01_superadmin-ott](screenshots/proof-2026-12-12/WIN-APX-01_superadmin-ott.png)

#### New findings (no fix yet: both sides look the same)

**F-6 — Super admin → School Management**

![F-6_superadmin-school-management](screenshots/proof-2026-12-12/F-6_superadmin-school-management.png)

**F-7 — Super admin → Content studio**

![F-7_superadmin-content-studio](screenshots/proof-2026-12-12/F-7_superadmin-content-studio.png)

#### Upload test (Windows app)

**1. Form filled: Abacus Level 1 Book, Star Juniors, SJ1**

![1-form-filled](screenshots/proof-2026-12-12/upload/1-form-filled.png)

**2. File uploaded**

![2-file-uploaded](screenshots/proof-2026-12-12/upload/2-file-uploaded.png)

**3. Saved to the OTT catalog**

![3-saved](screenshots/proof-2026-12-12/upload/3-saved.png)

**4. In the catalog: Stream ready**

![5-catalog-published](screenshots/proof-2026-12-12/upload/5-catalog-published.png)

### Modern Web Guidance

- **`accessibility`**: Load-error messages use `role="alert"` because a failed API read is the guide's critical case ("Critical | Modal / Alert | `assertive` (or `role="alert"`) | … | Session timeout, API failure"). The zoom lock was removed from `client/index.html` ("Test that text can be resized to at least 200% of its default size without loss of content or functionality"). Inputs (below 768 px) and textareas (below 640 px) use 16 px text so iOS Safari does not auto-zoom on focus now that zoom is allowed.
