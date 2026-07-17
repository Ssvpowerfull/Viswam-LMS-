# OPTIMIZATION_REPORT.md

**Scope:** `mobile/` performance pass (no business-logic / API-contract / UI-design changes)  
**Date:** 2026-07-17

---

## What changed

### Startup & context

| Change | Files | Why |
|---|---|---|
| Removed root `useWindowDimensions()` | `app/_layout.tsx` | Stops keyboard/rotation from re-rendering Auth/Theme/Stack |
| TV-only pointer provider mount | `TvPointerContext.tsx` | Phones no longer allocate pointer state/effects |
| Cheaper auth user equality (no `JSON.stringify`) | `auth.tsx` | Avoids stringify on every `/me` refresh compare |
| Deferred orientation/cast already present; kept | `_layout.tsx` | Non-critical native work stays off first paint |

### Lists & images

| Change | Files | Why |
|---|---|---|
| Horizontal `FlatList` + memoized cards + `getItemLayout` | `PathsVideoRow.tsx` | Continue-watching rows window correctly |
| Program rail `FlatList` + memoized posters | `StreamingDashboardShell.tsx` | My Programs rails window correctly |
| Banner carousel FlatList windowing props | `StreamingDashboardShell.tsx` | Fewer offscreen slides kept alive |
| OTT catalog FlatList tuning (`initialNumToRender`, `windowSize`, …) | `OttNativeApp.tsx` | Highest-traffic list mounts fewer cells |
| `React.memo` on OTT/Video cards | `OttStreamingVideoCard.tsx`, `VideoCard.tsx` | Parent state ticks don’t remount every card |
| Installed `expo-image` with `cachePolicy="memory-disk"` on hot thumbs | Paths/OTT/Video/dashboard/TV/student preview | Disk-cached remote thumbnails |

### Network & leaks

| Change | Files | Why |
|---|---|---|
| Exported `fetchWithTimeout` | `api.ts` | Shared AbortController timeout helper |
| `saFetch` uses timeout + catch | `super-admin/fetch.ts` | Super-admin calls no longer hang forever |
| Login uses `fetchWithTimeout` (30s) | `auth.tsx` | Stuck login spinner has a failure path |
| Release-check uses timeout (10s) | `app-update.ts` | Resume update probe can’t hang indefinitely |
| OTT catalog TTL (90s) + inflight | `ott-api.ts` | Dedupes concurrent catalog loads |
| Banner + periods inflight coalescing | `dashboard-banners.ts`, `periods.ts` | Concurrent focus refreshes share one request |

### Bundle / logging

| Change | Files | Why |
|---|---|---|
| `babel-plugin-transform-remove-console` (keep error/warn) in production | `babel.config.js` | Strips debug I/O from release JS |
| Metro `inlineRequires: true` | `metro.config.js` | Screens/modules load on demand |
| Lazy-load `xlsx` | `spreadsheet-preview.ts` | Keeps spreadsheet parser off cold start |

---

## Intentionally not changed

- API response shapes, routes, auth rules, navigation trees, visual design/tokens.
- Already-optimized caches (`student.ts`, `teacher-api.ts`, `admin-api.ts`, `exam-api.ts`, portal, token refresh).
- Super-admin full-list virtualization (large UX-adjacent refactor; documented as follow-up).
- Dropping `expo-av` (needs audio migration validation).

---

## Verification notes

- Local `:app:assembleDebug` can still fail on Windows when the repo path contains a space (`Vishwam LMS`) because `@dr.pogodin/react-native-static-server` CMake breaks — use EAS for release AABs.
- `expo-image` is a native module; Expo Go / EAS rebuild required for full cache behavior in production binaries.
