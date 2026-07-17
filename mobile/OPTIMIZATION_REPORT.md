# OPTIMIZATION_REPORT.md

What was fixed in this performance pass, with problem → root cause → solution → expected gain.

---

## A. Cache correctness (wrong programs flash)

### Problem
After login as user B, My Programs / dashboard briefly showed user A’s licensed products.

### Root cause
1. Disk keys were global (`viswam:screen-cache:teacher-dashboard`, etc.).
2. Teacher/admin disk clears were not awaited, so post-login hydrate re-read A’s data and stamped it “fresh.”
3. OTT / periods / Abacus portal memory caches survived sign-out.

### Solution
- `screen-cache.ts`: every write is `{ ownerId, data }`; reads reject other owners; `setScreenCacheOwner` tied to auth.
- `invalidateTeacherContentCache` / `invalidateAdminContentCache` now **await** disk clears.
- `clearSessionContentCaches` also clears OTT, periods, Abacus portal, folder fetch state.

### Performance / correctness gain
Eliminates cross-user UI flash. Hydrate only paints the signed-in account’s data.

---

## B. Login Time-to-Interactive

### Problem
~4 seconds before taps worked after login success.

### Root cause
Serialized SecureStore/AsyncStorage awaits before navigation; then a full catalog prefetch competed with first paint (JSON parse + regex sorts on the JS thread).

### Solution
- Parallelize independent clears; only await token write before prefetches.
- Fire **dashboard-only** warm fetch immediately after interactions.
- Delay My Programs / exams prefetch by **1.5s** so the landing screen gets the JS thread first.
- Prefetch marks `pathsCatalogFresh` when catalog lands.

### Expected gain
Dashboard interactive closer to **&lt;1s** after navigation on warm device; JS thread free for gestures during first paint.

---

## C. My Programs load time

### Problem
Opening My Programs took 15–25 seconds.

### Root cause
Uncompressed full Content docs (≤800 + ≤400 rows), cold network because freshness never marked, duplicate folder fetches, heavy server assignment resolution.

### Solution
| Layer | Change |
|---|---|
| Backend | `compression()` middleware (gzip JSON ≥1KB) |
| Backend | Field projection on learning-path browse + OTT catalog queries |
| Backend | Index `Content.pathTopicFolderId`, browse-aligned subject index, `Subject.productCode` indexes |
| Backend | 15s memo on `getProductAssignmentsForAdmin` |
| Backend | Batch content-count aggregations (teacher dashboard + student bootstrap) |
| Backend | `.lean()` + `.select()` on teacher dashboard heavy reads |
| Mobile | Prefetch marks catalog fresh |
| Mobile | Folder fetch coalesce + 90s TTL |
| Mobile | Don’t show “0 items” while pending — show “Loading content…” |
| Mobile | Deduped `countItemsInProductFolders` in productGroups |

### Expected gain
Cold browse: large reduction in transfer size (often **5–10×** with gzip + projection). Warm open within 90s of login: **&lt;1s** paint from memory/disk. Repeat opens within TTL: near-instant.

---

## D. Touch responsiveness during load

### Problem
Scrolling/tapping felt stuck while content loaded.

### Root cause
JS-thread saturation from catalog parse/sort/stringify, not a Modal overlay.

### Solution
- Defer heavy prefetch past first paint.
- Coalesce folder + catalog network so fewer concurrent JSON parses.
- Instant dashboard shell (no full-screen LoadingView gate) from earlier pass.
- Skeleton / “Loading content…” instead of blocking gates.

### Expected gain
Gesture responder stays alive; user can scroll and tap program tiles while counts fill in.

---

## E. Teacher / student dashboard API cost

### Problem
Dashboard endpoints slow on cold cache.

### Root cause
N+1 content counts; hydrated Mongoose docs; unbounded exam/video/assessment reads; noisy console logging.

### Solution
- One `Content.aggregate` `$group` for all subject counts.
- `.lean()` + field select on Class/User/Video/Assessment/Exam.
- ExamResult `.select('percentage createdAt')`.
- Removed per-request debug `console.log` of teacher objects.

### Expected gain
Fewer round trips and less CPU/memory per dashboard hit → faster TTI on mobile.

---

## Files touched (high level)

**Mobile:** `screen-cache.ts`, `session-content-cache.ts`, `auth.tsx`, `paths-prefetch.ts`, `path-topic-folders.ts`, `StreamingLearningPathsScreen.tsx`, `StreamingDashboardShell.tsx`, dashboards (teacher/admin/student).

**Backend:** `index.js` (compression), `adminLearningPathContent.js` (projection), `ottDownloadService.js`, `adminController.js`, `student-dashboard-bootstrap.js`, `productLicenseService.js`, `Content.js`, `Subject.js`.

---

## Verification notes

- Backend files syntax-checked with `node --check`.
- Mobile lints clean on edited auth/cache/paths files.
- Repo-wide `tsc` still reports pre-existing errors unrelated to this pass (Pressable typing, duplicate type fields).
- Restart the backend after pull so gzip + indexes + projections take effect. Indexes build on next process start / first query.
