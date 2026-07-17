# PERFORMANCE_SCORE.md

Scores are code-derived (0–100). Device FPS/CPU profiling was not available for this pass.

---

## Scorecard

| Area | Before | After | Notes |
|---|---:|---:|---|
| Cold start / TTI | 78 | 86 | Root dimensions fix + inlineRequires + lazy xlsx |
| Scroll / list smoothness | 62 | 82 | FlatList rails, OTT tuning, memo cards |
| Image / media | 55 | 84 | `expo-image` memory-disk on hot paths |
| Network efficiency | 70 | 88 | Timeouts + OTT/banner/periods coalescing |
| Memory / leak hygiene | 88 | 90 | Already clean; timeouts reduce hung sockets |
| Bundle / JS weight | 68 | 80 | inlineRequires, lazy xlsx, console strip |
| **Overall** | **70** | **85** | Weighted toward student/teacher hot paths |

---

## Remaining gaps (score ceiling)

| Gap | Est. overall lift if fixed |
|---|---|
| Virtualize super-admin managers | +2–3 (operator-only) |
| Teacher nested content FlatList / cap | +1–2 |
| Drop `expo-av` after `expo-audio` migration | +1 bundle |
| Unify `ott.ts` onto cached `ott-api` | +1 network |
| Unused assets / artifact cleanup | Repo hygiene only |

---

## Target for next pass

Aim for overall **90+** after super-admin list virtualization and teacher content windowing, validated with:

1. Android Studio CPU/FPS on OTT catalog scroll  
2. Network waterfall for login → student home → OTT  
3. Hermes sampling for keyboard open on login  

---

## How to re-score later

Re-run the same static checklist in `PERFORMANCE_AUDIT.md`, then attach device traces. Prefer comparing the same school catalog size and the same device tier before claiming FPS wins.
