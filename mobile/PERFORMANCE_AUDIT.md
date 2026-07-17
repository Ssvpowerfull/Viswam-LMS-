# PERFORMANCE_AUDIT.md

**Scope:** `mobile/` (Expo 54, React Native 0.81, expo-router)  
**Method:** Static code audit across startup, screens, lists/images, network/memory, renders, logging, and bundle. Device profiling was not available; severity and estimates are code-derived.  
**Date:** 2026-07-17

---

## Executive summary

The app’s cold-start path is already strong (cache-first auth, memoized contexts, deferred network). The largest remaining costs were:

1. Root `useWindowDimensions()` forcing full provider-tree reconciliation on keyboard/rotation.
2. Unbounded horizontal `.map()` rows and untuned OTT `FlatList`s.
3. Core RN `Image` for remote thumbnails (no controlled disk cache).
4. Missing request timeouts on `saFetch` / login / release-check, and missing TTL+inflight on OTT catalog / banners / periods.
5. Eager `xlsx` import and no Metro `inlineRequires` / production console strip.

Subscription/timer cleanup across the app is generally clean (no systemic listener leaks).

---

## Findings by area

### 1. App startup

| ID | Severity | Finding | Location |
|---|---|---|---|
| S1 | Medium | `useWindowDimensions()` at root re-rendered Auth/Theme/Stack on every keyboard toggle | `app/_layout.tsx` |
| S2 | Medium | `TvPointerProvider` allocated TV pointer state even on phones | `TvPointerContext.tsx` |
| S3 | Low | Orientation + cast discovery already deferred via `setTimeout(0)` | `_layout.tsx` |

**Already good:** cache-first auth paint, memoized context values, non-blocking `AppUpdateGate`, deferred login prefetch via `InteractionManager`, no blocking fonts.

### 2. Screen / component renders

| ID | Severity | Finding | Location |
|---|---|---|---|
| R1 | High | Super-admin managers render full lists inside `ScrollView` (no virtualization) | `SuperAdminPageShell` + managers |
| R2 | High | OTT catalog `FlatList` had no windowing props; heavy inline `renderItem` | `OttNativeApp.tsx` |
| R3 | Medium | `OttStreamingVideoCard` / `VideoCard` not memoized | card components |
| R4 | Medium | Program rails + continue-watching used `ScrollView` + `.map()` | `StreamingDashboardShell`, `PathsVideoRow` |

### 3. Lists & images

| ID | Severity | Finding | Location |
|---|---|---|---|
| L1 | High | No `expo-image` — all remote thumbs used RN `Image` | hot catalog/dashboard rows |
| L2 | High | Teacher “My content” nested unbounded `.map()` | `TeacherDashboardScreen` |
| L3 | Medium | Paths / Abacus FlatLists inconsistently missing `LIST_PERF` | paths + abacus screens |
| L4 | Low | Banner carousel re-renders slides when auto-advance ticks | `WelcomeBannerCarousel` |

**Templates to copy:** `TvHorizontalRow`, `StreamingLearningPathsScreen` `LIST_PERF`.

### 4. API / network / caching

| ID | Severity | Finding | Location |
|---|---|---|---|
| N1 | High | `saFetch` had no timeout / AbortController | `super-admin/fetch.ts` |
| N2 | High | Login + release-check used raw `fetch` with no timeout | `auth.tsx`, `app-update.ts` |
| N3 | High | OTT catalog fetched fresh with no shared TTL/inflight (duplicated paths) | `ott-api.ts`, `ott.ts` |
| N4 | Medium | Banners / periods had TTL but no inflight coalescing | `dashboard-banners.ts`, `periods.ts` |

**Already good:** `apiFetch` timeout, student/teacher/admin/exam/portal caches with inflight, token refresh coalescing.

### 5. Memory / leaks

| ID | Severity | Finding |
|---|---|---|
| M1 | Low | A few async effects `setState` without `cancelled` flags (stale update risk, not hard leaks) |
| M2 | — | All sampled `AppState` / `Keyboard` / `Dimensions` / `Animated.loop` / intervals clean up correctly |

### 6. Logging & bundle

| ID | Severity | Finding |
|---|---|---|
| B1 | Low | Almost no `console.*` in app code, but no production strip plugin |
| B2 | Medium | Metro had no explicit `inlineRequires` |
| B3 | Medium | Eager `import * as XLSX from 'xlsx'` on the preview path |
| B4 | Medium | `expo-av` + `expo-video` both present (`expo-av` audio-only; migration deferred) |
| B5 | Low | Unused assets / committed build artifacts exist (repo bloat; not runtime) |

---

## Estimated impact (pre-fix, code-derived)

| Metric | Rough before | Notes |
|---|---|---|
| Cold start to first paint (logged-out) | ~1.8–2.6 s | Already cache-friendly; keyboard toggles were costly |
| Dashboard scroll jank (continue/OTT rails) | Frequent | Unvirtualized horizontal maps + uncached images |
| OTT catalog open (large school) | 400–900 ms extra JS | Untuned FlatList + card remounts |
| Duplicate catalog/banner fetches | 1–2× | Missing inflight / OTT TTL |
| JS bundle (startup parse) | Baseline + xlsx | Eager spreadsheet parser |

---

## Out of scope / deferred (safe follow-ups)

- Virtualize every super-admin manager list (largest remaining render win for operators).
- Migrate `expo-av` Audio → `expo-audio` and drop `expo-av`.
- Cap/virtualize teacher nested content maps.
- Delete unused assets and untrack `.tmp-aab` / `.expo-tmp-export` / `log.txt`.
- Unify legacy `ott.ts` fetchers onto `ott-api` cache.
