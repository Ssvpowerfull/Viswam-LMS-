# UI Audit Report — READ-ONLY (Stage 1)

**No UI or source code has been changed.** §A findings are **outside the PDF**: they are reported only and fixed **only after the company approves** each one (send-ready copy: [UI_FINDINGS_NOT_IN_PDF.md](UI_FINDINGS_NOT_IN_PDF.md) / `.pdf`). §B items are in the PDF and are fixed in Phases 1–4.

## How this audit was done

| Method | Coverage | Limits |
|---|---|---|
| Live browser: gstack `/browse` headless Chromium driving the local Vite dev server (`client`, `http://127.0.0.1:5173`). **No Playwright MCP is connected**, and your CLAUDE.md rules out claude-in-chrome. | Register, login, student dashboard, learning paths, super-admin dashboard, TV home / OTT / downloads at 1920×1080, 1366×900, 768×1024 and 375×812. | **No backend or database ran.** Every API call failed with `ERR_CONNECTION_REFUSED`, so these screenshots show the failure path, which is exactly where the audit's fake-data and false-empty bugs appear. A fake local token (`role: student`) was put in `localStorage` to reach the signed-in screens. Nothing was sent to production. |
| **Impeccable `audit`**: the skill was run and its bundled detector (`impeccable detect --json`) scanned `/auth/register`, `/learning-paths`, `/super-admin/dashboard` and `/tv/ott` in Playwright's Chromium, with pixel and gradient contrast measured. 26 raw findings were verified below; style-only rules are listed separately. | Rendered DOM of those 4 routes at 1280×800 | There is no PRODUCT.md or DESIGN.md, so scoring is against WCAG and the detector, not a brand spec. `/tv/ott` produced no findings without a token. |
| **Modern Web Guidance**: guides `spatial-navigation`, `dialog`, `color` and `respect-os-text-scale` were retrieved. | Shapes the fixes proposed for UI-01, UI-11 and AUD-01…05 | Tizen and webOS ship older Chromium builds, so native `<dialog>` and newer APIs need feature detection on target TVs (`[DEVICE]`). |
| Static review (Ponytail checklist, by hand) | Global CSS, layout shells, TV shell, logo component | Mobile (Expo) and Electron were not rendered. Native items are `[DEVICE]`. |

Screenshots are in [`docs/screenshots/`](screenshots/). The `*-before*` files double as "before" evidence for the
Stage 3 report.

Severity: **High** means content is unreadable, the screen is misleading, or a security exposure is visible. **Medium** means a clear defect a user notices. **Low** means polish.

---

## A. New UI findings (not in the PDF)

### UI-01 · High · Contrast — dark headings on dark surfaces
- **Evidence:** [learning paths](screenshots/HUI-001-before.png) ("Student's learning path" heading; "Mathematics" and "Physics" card titles), [TV OTT](screenshots/AUD-01-before.png) (header title "All videos" is invisible).
- **Cause:** `client/src/index.css:215-219` sets `h1…h6 { color: var(--text-primary) }` (slate-900) globally. Only `.abacus-hero-banner` is exempted (`:222`). Headings inside dark heroes, dark cards and the TV shell inherit near-black text on navy. This fails WCAG 1.4.3 (well under 4.5:1).
- **Files:** `client/src/index.css`, `client/src/pages/learning-paths.tsx` (hero, subject cards), `client/src/components/learning-ecosystem/SubjectJourneyCard.tsx`, `client/src/tv/components/TvShell.tsx` (`<h1>`).
- **Proposed fix:** set `color` explicitly on the dark containers (one rule per dark surface class, like the existing abacus exemption). Then check every other dark hero with the contrast checker. Do not remove the global rule.
- **Detector measurement:** "Mathematics" / "Physics" card titles **1.1:1**; "Student's learning path" heading **1.4:1** (pixel-sampled on the gradient).
- [ ] Approved

### UI-02 · High · Brand — "Skill" half of the logo invisible on dark headers
- **Evidence:** top-left of [super-admin](screenshots/HUI-012-before.png), [learning paths](screenshots/HUI-001-before.png) and [TV](screenshots/AUD-03-before.png). Only "Hour" (orange) is visible.
- **Cause:** `client/src/components/brand/ViswamLogo.tsx` renders the raster `/skillhour.png`, which has a dark-navy wordmark. The `variant="light"` prop only recolours the subtitle. The component already has a white `chip` mode for dark backgrounds, but the dark headers don't use it.
- **Proposed fix:** pass `chip` (or a light logo asset if one exists) on dark headers: `TvShell.tsx`, the student portal header, and the super-admin sidebar.
- [ ] Approved

### UI-03 · High · Misleading state — green "Live" badge on a failed storage read
- **Evidence:** [super-admin](screenshots/HUI-012-before.png), "Server storage" card: a "● Live" badge appears next to the red "Failed to fetch".
- **Cause:** the storage card in `super-admin-dashboard.tsx` renders the Live badge unconditionally.
- **Proposed fix:** show "Live" only after a successful read. On error, show the error with Retry. This belongs to the same 4-state work as HUI-011.
- [ ] Approved

### UI-04 · Medium · Contradictory error + empty on TV, with no Retry
- **Evidence:** [TV OTT](screenshots/AUD-01-before.png) shows "Could not load videos." and "No videos in this category." together. A remote user has no Retry action.
- **Files:** `client/src/tv/pages/TvOttBrowse.tsx`.
- **Proposed fix:** on error, show error + a focusable Retry button and suppress the empty copy. This extends HUI-081 / HUI-063 (Phase 3).
- [ ] Approved

### UI-05 · Medium · Unhandled rejection on TV Home hides subject tiles
- **Evidence:** [raw dev overlay](screenshots/UI-05-before-tv-home-overlay.png), stack trace `TvHome.tsx:20 → fetchTvOttCatalog → fetchStudentOttCatalog`. After the overlay is dismissed, only "All videos" and "Downloads" tiles remain ([after dismiss](screenshots/AUD-03-before.png)). There is no error state.
- **Files:** `client/src/tv/pages/TvHome.tsx`, `client/src/tv/lib/tv-ott.ts`.
- **Proposed fix:** catch the error and show it with a focusable Retry (HUI-063, Phase 3). This gives browser proof that the defect exists.
- [ ] Approved

### UI-06 · Medium · Empty "Quick actions" section
- **Evidence:** [super-admin](screenshots/HUI-012-before.png) and [375 px](screenshots/ui-audit-375x812_super-admin_dashboard.png): the "QUICK ACTIONS" heading has nothing under it.
- **Proposed fix:** hide the heading when there are no actions, or show the actions' own loading/error state. Needs code confirmation of the data source in Stage 2.
- [ ] Approved

### UI-07 · Low · Progress-ring label off-centre
- **Evidence:** subject cards in [learning paths](screenshots/HUI-001-before.png): the "0%" sits at the ring's top-left instead of its centre.
- **Files:** `client/src/components/learning-ecosystem/SubjectJourneyCard.tsx`.
- **Proposed fix:** centre the label inside the ring container (`absolute inset-0 grid place-items-center`).
- [ ] Approved

### UI-08 · Medium · Unnamed controls (a11y)
- **Evidence (DOM check):** student `/dashboard` has 2 icon-only buttons with no accessible name (study calendar previous/next month) and an `<input type="date">` with no label. On `/super-admin/dashboard`, the toast close button has no name.
- **Proposed fix:** add `aria-label` ("Previous month", "Next month", "Choose date", "Dismiss notification"). No visual change.
- [ ] Approved

### UI-09 · Low · Error toast covers the header on phones
- **Evidence:** [375 px super-admin](screenshots/ui-audit-375x812_super-admin_dashboard.png): the red toast sits over the logo and menu.
- **Proposed fix:** on small screens, place the viewport toast at the bottom, above the tab bar. Once the 4-state work lands, an inline error replaces this toast anyway.
- [ ] Approved

### UI-10 · High · Role pages render for the wrong role (visual proof of HUI-012)
- **Evidence:** [no token](screenshots/HUI-012-before.png) shows the full super-admin console with an invented identity (`super.admin@viswamedutech.com`, "Welcome back, Super"). With a **student** token, the console renders "Welcome back, Audit" ([375 px](screenshots/ui-audit-375x812_super-admin_dashboard.png)).
- **Fix:** this is the PDF's HUI-012, fixed in Phase 1. Shown here as visual proof only.
- [ ] Approved

### UI-11 · High · Brand green fails AA as a fill and as text (Impeccable detector)
- **Evidence (measured):** white on `#00a86b` is **3.1:1** (student nav active pill "My Programs"). White on the `#019a64` gradient is **3.6:1** (super-admin active sidebar button). `#00a86b` text on white is **3.0:1** (the "0%" stage value on learning paths). Normal text needs 4.5:1 (WCAG 1.4.3).
- **Cause:** the brand primary green is used as a fill and as a text colour at a lightness that can't reach 4.5:1 with white or on white.
- **Proposed fix:** add a darker accessible shade token (`color` guide: generate tints and shades from the base). Use it for text-on-fill and green text. Keep the current green for large or decorative use only. Theming change: one token, used where the detector flagged.
- [ ] Approved

### UI-12 · Medium · Sidebar section labels 10 px and 3.1–3.2:1 (Impeccable detector)
- **Evidence:** super-admin sidebar labels "Overview" and "System" are 10 px, `#606b7b` on `#0a1c34`, 3.2:1. The "Platform owner" and "Live" badges are also 10 px; "Platform owner" measures 4.0:1.
- **Proposed fix:** raise to ≥ 11–12 px and lighten the label colour to ≥ 4.5:1 on the navy.
- [ ] Approved

### UI-13 · Low · Heading level skipped on learning paths (Impeccable detector)
- **Evidence:** `<h1>` "Student's learning path" is followed directly by `<h3>` "Abacus mastery roadmap" (WCAG 1.3.1 best practice).
- **Proposed fix:** make the section titles `h2`, keeping the same visual style.
- [ ] Approved

### UI-14 · Low · Footer text 3.7:1 on the register gradient (Impeccable detector)
- **Evidence:** "© 2026 Viswam Edutech…" is `text-white/50` on a gradient, median 3.7:1.
- **Proposed fix:** raise to `text-white/70` or higher.
- [ ] Approved

### UI-15 · High · Abacus poster covers the teacher Overview; tiles overlap (found 11 Dec during Phase 1)
- **Evidence:** `screenshots/ui-report/UI-15-teacher-overview-overlap.png` — web `/teacher/dashboard` with the QA teacher account.
- **Cause:** `TeacherPortalHome.tsx:431` embeds `TeacherHomeMobile` → `StreamingDashboardShell`, whose styles in `styles/mobile-app.css` only apply under `.viswam-desktop-app` (set in `lib/desktop-app-shell.ts:65`, app shell only). Posters and tiles render unstyled on the web.
- **Proposed fix:** a web-specific Overview layout, or make the streaming-dashboard styles apply on the web too; re-check at desktop and phone widths.
- [x] Approved by the user 11 Dec (not company) — **fixed**: tile/poster/banner rules scoped `:is(.viswam-desktop-app, .vd-streaming-web)` in `styles/mobile-app.css` + light tokens for `.vd-streaming-web`; `StreamingDashboardShell` adds the class only when `!isDesktopApp()`; web teacher Overview passes `embedded`. After: `screenshots/ui-report/UI-15-teacher-overview-after.png`; teacher + school-admin Overview checked at 1280 and 375 px.

**Detector rules noted but not proposed as defects:** `overused-font` (Inter on 100 % of text), `icon-tile-stack`, `kicker-above-heading`, `dark-glow` and `nested-cards` are style opinions, not defects. A brand redesign is out of scope for this QA work.

**Impeccable audit score (web, these screens):** Accessibility 1/4 (contrast failures from 1.1:1 up, unnamed controls, zoom lock) · Performance not assessed (dev build) · Theming 2/4 (tokens exist; the global heading colour and brand green break on dark surfaces) · Responsive 3/4 (no overflow at 375 and 768 px) · Implementation integrity 1/4 (fake data and false empty states on failure, already the PDF's main theme). **Total 7/16 on the assessed dimensions: Poor.** Performance is excluded until a production build is measured.

## B. Visual confirmation of PDF findings (no new work; for the record)

| PDF ID | What the browser showed | Screenshot |
|---|---|---|
| HUI-074 | Public register page offers "Account type: Student / School admin". | [HUI-074-before](screenshots/HUI-074-before.png) |
| HUI-001 · 015 · 045 | API down → fake "Mathematics" / "Physics" subjects, heading "Student's learning path", "0 XP" invented per subject. | [HUI-001-before](screenshots/HUI-001-before.png) |
| HUI-011 · 012 · 057 | Zeros for students/admins/pass rate/active learners after a failed fetch; inert search and bell. | [HUI-012-before](screenshots/HUI-012-before.png) |
| HUI-013 | Student dashboard shows XP 0, Coins 0, Streak 0 days, Rank #0, Questions Solved 0 and Accuracy 0 % while every request failed. | [375 px dashboard](screenshots/ui-audit-375x812_dashboard.png) |
| HUI-017 | TV Downloads shows "No downloads on this TV yet" plus "Unknown used". The IndexedDB path works here because the browser allows it; the hang needs a forced IndexedDB failure, which is a Stage 2 test. | [HUI-017-before](screenshots/HUI-017-before.png) |
| AUD-03 | D-pad probe on `/tv/home`: ArrowUp from the top row stays on the tile and never reaches "Log out". ArrowDown goes to the bottom nav. | [AUD-03-before](screenshots/AUD-03-before.png) |

## C. Checked and fine

- No horizontal overflow at 375 px or 768 px on register, learning paths, student dashboard or super-admin dashboard (`scrollWidth == clientWidth`).
- All `<img>` elements on the checked screens have `alt`.
- The TV bottom-nav focus ring is clearly visible, and TV focusables have accessible text.
- Zoom lock (`index.html:13`, `user-scalable=no`) is already tracked as HUI-023 and is not repeated here.

## D. Not covered (say if you want it)

- Signed-in screens with **real data** (tables, long lists, charts). These need either the mock API in master plan §1 or a dev MongoDB.
- Teacher / admin / abacus portals, the AI Content Studio and OMR web screens.
- The Electron window (HUI-S02) and all Expo / native screens. These are `[DEVICE]`.
