# BEFORE_AFTER.md

Netflix-style UX targets vs observed behaviour before this pass, and the intended after state.

---

## Login → dashboard

| Metric | Before | After (target / change) |
|---|---|---|
| Storage work before navigate | 6+ sequential SecureStore/AsyncStorage awaits | Parallel clears; only token awaited |
| Prefetch vs first paint | Full catalog + folders + paths immediately | Dashboard warm only; catalog deferred 1.5s |
| Full-screen loader on home | Yes until API returned | Shell paints immediately; programs skeleton if empty |
| Cross-user flash | Possible (global disk cache) | Blocked (owner-scoped envelope + awaited clears) |

**User-visible before:** spinner / frozen UI for ~4s, sometimes wrong tiles.  
**User-visible after:** home chrome + My Programs row appear immediately; correct account only; taps work while stats fill in.

---

## My Programs browse

| Metric | Before | After |
|---|---|---|
| First open after login | Always network (freshness never marked) | Warm if prefetch finished (marked fresh) |
| Payload | Full Content docs, no gzip | Projected fields + gzip |
| Folder API | 2–3 duplicate fetches, no coalesce | Coalesced + 90s TTL |
| Subtitle while loading | “0 items” | “Loading content…” |
| Item-count work | `countItemsInProductFolders` ×2 per group | Once per group |

**User-visible before:** 15–25s wait, laggy scroll, zero counts.  
**User-visible after:** product list from cache in &lt;1s when warm; loading labels instead of zeros; background refresh.

---

## Network / server

| Area | Before | After |
|---|---|---|
| Response encoding | Raw JSON | gzip (`compression`) |
| Learning-path Content query | No `.select` on browse | Explicit browse projection |
| `pathTopicFolderId` query | Unindexed | Indexed |
| Assignments helper | 2–3 DB hits × N callers | 15s memo |
| Subject content counts | N× countDocuments | 1 aggregate |
| Teacher dashboard docs | Hydrated + fat selects | `.lean()` + narrow selects |

---

## Touch / scrolling

| Area | Before | After |
|---|---|---|
| JS thread at login | Catalog parse/sort during first frame | Deferred past first interactions |
| List virtualization | Improved in prior pass (FlatList + expo-image) | Retained |
| Overlay blocking taps | Pending Modal unused on this path | Unchanged (not the freeze source) |

---

## What did **not** change (intentionally)

- Business rules for licensing / folder visibility.
- API URL contracts (same endpoints; smaller bodies).
- Visual redesign beyond loading labels / skeletons already introduced.
