# BENCHMARK.md

Measurement plan and estimated gains. Device numbers below are **engineering estimates** from code-path analysis (payload shape, query counts, JS work), not Flipper traces on a production phone. Use the checklist at the bottom to replace estimates with measured values.

---

## Targets (product)

| Gate | Target |
|---|---|
| App launch (cached session) | &lt; 2s to interactive shell |
| Dashboard interactive after login | &lt; 1s |
| My Programs (warm, &lt;90s after prefetch) | &lt; 1s |
| My Programs (cold network) | Dominated by RTT + payload; aim ≪ 15–25s prior |
| Touch during background refresh | Always responsive |
| Scroll | 60 FPS on mid-range Android when lists are virtualized |

---

## Estimated impact of this pass

| Change | Approx. effect |
|---|---|
| gzip on API JSON | **~5–10×** smaller transfer for catalog/dashboard JSON on cellular |
| Content field projection | Removes description / storage / publishSchedule / etc. — often **30–60%** smaller documents before gzip |
| Awaited + owner-scoped disk cache | **100%** elimination of cross-user flash (correctness) |
| Deferred catalog prefetch (1.5s) | Moves **100–300ms+** of JS parse/sort off the first interaction window |
| `markPathsCatalogFresh` from prefetch | Warm My Programs open skips network → **sub-second** when prefetch completed |
| Folder coalesce | Cuts **1–2** redundant folder round-trips per open |
| Assignments memo (15s) | Removes **2–4** duplicate DB round-trips per content request |
| Content-count aggregation | Teacher/student dashboard: from **~3N** queries to **N resolve + 1 aggregate** |
| `pathTopicFolderId` index | Removes collection scan on folder-content query |

---

## How to measure on device

1. Restart backend (pick up compression, indexes, projections).
2. Clear app data or install fresh build; log in as teacher.
3. Use Chrome DevTools → Network (Metro) or a proxy (Charles) and record:
   - Time from login HTTP 200 → first dashboard paint (screenshot or React DevTools).
   - `/api/teacher/dashboard` TTFB + transfer size (Content-Encoding: gzip?).
   - `/api/teacher/learning-paths/content` size before/after this deploy.
4. Open My Programs within 30s of login (warm) and after 2+ minutes (cold).
5. Repeat with Android GPU / JS FPS monitor while scrolling My Programs during first load.

### Suggested log table

| Run | Role | Scenario | Dashboard TTI | Programs open | Catalog bytes | gzip? |
|---|---|---|---|---|---|---|
| 1 | teacher | cold login | | | | |
| 2 | teacher | warm programs | | | | |
| 3 | student | cold login | | | | |
| 4 | admin | cold login | | | | |

---

## Known limits

- First **cold** My Programs open still waits on Mongo license resolution; server work remains heavier than a pure CDN catalog. Projection + gzip + memo + indexes attack the worst parts; further wins need ETag/delta or a dedicated “browse summary” endpoint (counts only, then paginated folder contents).
- Indexes appear after the Node process loads models; large collections may need a one-time `createIndexes` in MongoDB Atlas if auto-build is slow.
- Local Windows path-with-spaces APK builds are unrelated to runtime UX; use EAS for release binaries.
