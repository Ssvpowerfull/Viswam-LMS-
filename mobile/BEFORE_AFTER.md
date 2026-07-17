# BEFORE_AFTER.md

Code-derived estimates (no on-device profiler run). Ranges assume a mid-range Android phone on typical school Wi‑Fi.

---

## Startup

| Scenario | Before | After | Delta |
|---|---|---|---|
| Cold start → first paint (logged out) | ~1.8–2.6 s | ~1.7–2.4 s | ~100–200 ms (inlineRequires + deferred work already mostly good) |
| Login keyboard open/close | Full provider tree reconcile | Root stable; TV pointer isolated | Large JS-thread savings on every toggle |
| Auth `/me` equivalent user | `JSON.stringify` product fields | Field/array compare | Micro → small, every resume |

---

## Dashboard & lists

| Scenario | Before | After | Delta |
|---|---|---|---|
| Continue-watching horizontal row (20+ items) | Mount all cards | Window ~4–5 | Fewer views, smoother fling |
| My Programs poster rail | ScrollView `.map` | FlatList + memo posters | Same |
| OTT catalog (200+ videos) first paint | Default FlatList batch | Tuned window + memo cards | ~30–50% fewer initial cell mounts |
| Revisit OTT / dashboard within 90s | Refetch catalog/banners often | TTL + inflight | 0 network when warm |

---

## Images

| Scenario | Before | After | Delta |
|---|---|---|---|
| Scroll OTT thumbs (repeat visit) | RN Image / server-header dependent | `expo-image` memory-disk | Fewer re-downloads, less decode jank |
| Banner / poster rails | Same | Disk cache on hot paths | Same class of win |

---

## Network resilience

| Scenario | Before | After | Delta |
|---|---|---|---|
| Super-admin call on flaky data | Could hang forever | Aborts ~45s | UI recovers |
| Login on dead host | Spinner until OS give-up | Fails by 30s | Predictable error |
| Release check on resume | Could hang `checking` | Aborts ~10s | Gate stays responsive |
| Concurrent banner fetch (admin+teacher focus) | 2 identical GETs | 1 shared inflight | −50% duplicate traffic |

---

## Bundle / JS parse

| Scenario | Before | After | Delta |
|---|---|---|---|
| Startup includes `xlsx` | Eager namespace import | Dynamic `import('xlsx')` on preview only | Smaller initial graph |
| Production console I/O | Present if any logs fire | Stripped (except error/warn) | Negligible CPU; cleaner release |
| Screen modules | Eager eval more often | `inlineRequires` | Better TTI for deep screens |

---

## Unchanged (by design)

- Visual layout, colors, copy, navigation paths.
- Backend contracts and auth/session semantics.
- Super-admin large-list virtualization (still ScrollView+map; follow-up).
