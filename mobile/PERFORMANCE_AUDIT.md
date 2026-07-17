# PERFORMANCE_AUDIT.md

Principal React Native / OTT-style performance audit of Vishwam LMS mobile + the Node APIs that feed it.

Audit date: 2026-07-17  
Scope: login → dashboard → My Programs → touch responsiveness → network → lists → images → cache correctness.

---

## Executive summary

The app did **not** behave like Netflix/Prime on cold login. Four systemic failures stacked:

| Symptom | Primary root cause |
|---|---|
| ~4s unresponsive after login | Serialized SecureStore/AsyncStorage chain + prefetch JSON work colliding with first paint |
| Wrong programs flash | Global (non-user-scoped) disk caches + unawaited clears racing post-login hydrate |
| My Programs 15–25s | Full unprojected Content payloads, no gzip, heavy Mongo pipeline, no prefetch freshness mark |
| Laggy touch while loading | JS-thread: `JSON.parse`/`stringify` of large catalogs + regex-heavy sorts recomputed 5–7× |

---

## 1. Login / Time-to-Interactive

### Findings
- `signIn` awaited 6+ storage ops **in series** before `router.replace` could run (SecureStore round-trips on Android often 50–300ms each).
- Immediately after navigation, `InteractionManager.runAfterInteractions` fired the **full** My Programs catalog + learning-paths + folders + exams prefetch — parsing and sorting hundreds of rows on the JS thread during first paint.
- Landing screens (teacher/admin/student) each ran their own hydrate + 4–10 parallel fetches with multi-`setState` storms.

### Severity
**P0** — blocks the product promise of “interactive within 1s after login.”

---

## 2. Wrong-user / stale UI (cache correctness)

### Findings
- `screen-cache.ts` keyed as `viswam:screen-cache:<name>` with **no user id**.
- Teacher/admin `clearScreenCache` calls were `void` (fire-and-forget). Sign-in cleared memory then immediately hydrated disk — often still holding the previous user’s payload — and **re-stamped** it `Date.now()` so it looked fresh for 90s.
- OTT catalog, periods, and Abacus portal profile memory caches were **never** cleared on auth change.

### Severity
**P0** — incorrect licensed content is a trust/compliance failure, not just a UX bug.

---

## 3. My Programs browse (15–25s)

### Client
- Cold open always hit network because prefetch never called `markPathsCatalogFresh`.
- Folder endpoint had **no in-flight coalesce** and re-fetched on every warm load.
- `productGroups` useMemo recomputed 5–7 times as load state settled; `countItemsInProductFolders` ran twice per product; `sortLearningPathContentRows` runs O(n log n) with multiple regexes per comparison.

### Server
- `/api/{admin|teacher|student}/learning-paths/content` returned **full Content documents** (description, storage keys, publishSchedule, …) up to 800 + 400 rows.
- `compression` package was installed but **never mounted**.
- Missing index on `Content.pathTopicFolderId` → collection scan.
- `getProductAssignmentsForAdmin` uncached and called 3–5× per request.
- Teacher dashboard N+1: ~3 queries per subject for content counts.

### Severity
**P0** for My Programs; **P1** for dashboard cold load.

---

## 4. Touch / JS-thread

### Findings
- Large `JSON.parse` of screen-cache blobs on hydrate (twice: auth prefetch + screen mount).
- `writeScreenCache` `JSON.stringify` of full learning-path arrays on every successful fetch.
- No UI-blocking Modal was the main issue; the freeze was **CPU on the JS thread**, which starves the gesture responder.

### Severity
**P0** while catalogs are loading.

---

## 5. Lists / images / video (secondary)

Earlier pass already moved program rails and OTT cards to `FlatList` + `expo-image` `memory-disk`, memoized posters, added list windowing props. Remaining risk is still payload size (fixed via projection + gzip) rather than list virtualization.

---

## 6. Screens audited

| Screen | First paint risk | Interaction risk | Notes |
|---|---|---|---|
| Login (`PremiumAuthExperience`) | Low | Low | Light theme redesign; not the freeze source |
| Home redirect | Medium | Medium | Dual `Redirect` + `replace` race (minor) |
| Teacher dashboard | High → mitigated | High → mitigated | Instant shell + deferred prefetch |
| Admin home | High → mitigated | High → mitigated | Same pattern |
| Student dashboard | High → mitigated | High → mitigated | Placeholder profile; deferred exams |
| StreamingLearningPathsScreen | Critical → mitigated | Critical → mitigated | Freshness + coalesce + no false “0 items” |
| OTT detail / preview | Medium | Medium | Metadata separate from catalog |

---

## Priority backlog (remaining / follow-ups)

1. Move `JSON.stringify` of large screen caches off the critical path (InteractionManager / microtask batch).
2. Memoize `sortLearningPathContentRows` keys (period/lesson numbers) to kill regex in the comparator.
3. Defer `writeScreenCache` until after interactions.
4. Verify `AuthSession.accountKey` index under load.
5. Consider ETag / `If-None-Match` for learning-path content (delta updates).
6. Instrument Flipper / React Native Performance Monitor on device for real FPS numbers.
