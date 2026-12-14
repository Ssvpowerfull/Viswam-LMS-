# SkillHour — UI Findings Not in the QA Audit Report

**Build:** branch `v2-testing` (the snapshot audited in *SkillHour Consolidated QA Audit Report*, 7 Dec 2026)

**Date:** 11 December 2026 (review) · updated 12 December 2026 (all fixed)

**Type:** review of the audited build; each finding now ends with what was fixed and how it was checked

**Scope:** web student portal, teacher portal, super-admin console, registration page, Smart TV web app

## Summary

**Status: all 14 fixed.** These findings were outside the agreed audit scope. **UI-15** was fixed on 11 Dec 2026 (approved by the project lead because it breaks the teacher's first screen); **UI-01 to UI-14** were fixed on 12 Dec 2026 at the project lead's request. Each section below ends with the fix and the browser measurement. They are **additional** to the 125 findings in the QA Audit Report. None of them repeats an
audit ID. Where a finding is related to an audit item, the related ID is named.

| # | Severity | Finding | Where |
|---|---|---|---|
| UI-01 | High | Dark headings on dark backgrounds are unreadable (1.1:1 to 1.4:1 contrast) — **fixed** | Learning paths, TV header |
| UI-02 | High | "Skill" half of the logo disappears on dark headers — **fixed** | Super-admin, student portal, TV |
| UI-03 | High | Green "Live" badge shown while the storage read has failed — **fixed** | Super-admin dashboard |
| UI-11 | High | Brand green fails the minimum contrast for text (3.0:1 to 3.6:1) — **fixed** | Student nav, super-admin sidebar, learning paths |
| UI-15 | High | Abacus poster covers the teacher Overview; program tiles overlap — **fixed** | Teacher portal (web) |
| UI-04 | Medium | TV shows "Could not load videos" and "No videos" together, with no Retry — **fixed** | TV → Browse OTT |
| UI-05 | Medium | TV Home silently loses its subject tiles when the catalog request fails — **fixed** | TV → Home |
| UI-06 | Medium | "Quick actions" heading with nothing under it — **fixed** | Super-admin dashboard |
| UI-08 | Medium | Calendar arrows, date field and toast close button have no accessible name — **fixed** | Student dashboard, super-admin |
| UI-12 | Medium | Sidebar section labels are 10 px at 3.2:1 contrast — **fixed** | Super-admin sidebar |
| UI-07 | Low | Progress-ring percentage sits off-centre — **fixed** | Learning-path subject cards |
| UI-09 | Low | Error toast covers the header on phones — **fixed** | Super-admin at 375 px |
| UI-13 | Low | Heading level jumps from h1 to h3 — **fixed** | Learning paths |
| UI-14 | Low | Footer text 3.7:1 on the register gradient — **fixed** | Registration page |

**Severity:** High = users can't read it, or it shows something untrue. Medium = a broken or confusing state,
or a blocked assistive-technology path. Low = polish or best practice.

**How the screens were captured:** the audited build ran locally in Chromium at 1366×900 (web), 1920×1080
(TV) and 375×812 (phone), with the API not reachable. Contrast, logo and layout findings (UI-01, 02, 07,
11–14) do not depend on data. The state findings (UI-03 to UI-06, UI-09) are exactly what a user sees when a
request fails. Contrast values were measured by an automated checker that samples the rendered pixels.
WCAG 2.2 AA requires 4.5:1 for normal text and 3:1 for large text.

---

## UI-01 · High · Dark headings on dark backgrounds

**What's wrong:** page and card headings render in near-black text on navy surfaces, so they are practically
invisible: the learning-path heading, the "Mathematics" / "Physics" card titles, and the TV header title.

![Learning path heading](screenshots/ui-report/UI-01a-learning-path-heading.png)
![Subject card titles](screenshots/ui-report/UI-01b-subject-card-titles.png)
![TV header title "Viswam OTT"](screenshots/ui-report/UI-01c-tv-header-title.png)

**Measured:** card titles **1.1:1**, page heading **1.4:1** (needs 4.5:1, or 3:1 for large text).

**Cause:** `client/src/index.css` (lines 215–219) colours every `h1`–`h6` dark (`--text-primary`). Only the
Abacus banner is exempted, so headings inside other dark heroes, dark cards and the TV shell inherit dark
text.

**Files:** `client/src/index.css`, `client/src/pages/learning-paths.tsx`,
`client/src/components/learning-ecosystem/SubjectJourneyCard.tsx`, `client/src/tv/components/TvShell.tsx`.

**Suggested fix:** set a light text colour on each dark surface, the same way the existing Abacus exemption
does, and re-check every dark hero with a contrast checker.

**Fixed (12 Dec 2026):** headings inside `.eco-hero`, `.eco-subject-card` and `.tv-shell` now take their surface's light text colour (`client/src/index.css`, next to the Abacus exemption). Measured white on all three.

![After: learning-path heading and cards](screenshots/ui-report/UI-01-13-learning-paths-after.png)

## UI-02 · High · "Skill" half of the logo disappears on dark headers

**What's wrong:** on dark headers only "Hour" (orange) is visible. The navy "Skill" wordmark blends into the
background. The same logo renders correctly on the white tile of the registration page (last image).

![Super-admin sidebar logo](screenshots/ui-report/UI-02a-logo-super-admin.png)
![TV header logo](screenshots/ui-report/UI-02b-logo-tv.png)
![Logo rendered correctly on white (registration page)](screenshots/ui-report/UI-02c-logo-correct-on-white.png)

**Cause:** `client/src/components/brand/ViswamLogo.tsx` uses the raster `/skillhour.png`, which has a dark
wordmark. `variant="light"` only recolours the subtitle. The component already has a white `chip` mode for
dark backgrounds, but the dark headers don't use it.

**Suggested fix:** use `chip` (or a light-on-dark logo file) on the TV header, the student-portal header and
the super-admin sidebar.

**Fixed (12 Dec 2026):** the student header, super-admin sidebar (desktop and phone), TV header and TV login now use the logo's white `chip` mode. The phone headers use the smaller size so the chip fits (checked at 375 px).

![After: TV header](screenshots/ui-report/UI-01-02-tv-home-after.png)

## UI-03 · High · Green "Live" badge on a failed storage read

**What's wrong:** the "Server storage" card shows a green **● Live** badge while the same card says
"Failed to fetch". The badge tells the operator everything is healthy when the reading failed.

![Live badge next to Failed to fetch](screenshots/ui-report/UI-03-live-badge-on-failure.png)

**Cause:** the badge in `client/src/pages/super-admin-dashboard.tsx` renders unconditionally.

**Suggested fix:** show "Live" only after a successful read. On error, show the error with a Retry button.
Related audit item: HUI-011 (same dashboard's failure handling).

**Fixed (12 Dec 2026):** the storage card shows **Live** only after a successful read; a failed read shows the error card with **Retry**. The dashboard and student-analytics headers drop their Live badge while the statistics read has failed.

![After: super-admin dashboard with storage read failing](screenshots/ui-report/UI-02-03-11-12-superadmin-after.png)

## UI-04 · Medium · TV shows an error and an empty state together, with no Retry

**What's wrong:** Browse OTT shows "Could not load videos." and "No videos in this category." at the same time.
The second line is untrue (nothing was loaded), and a TV-remote user has no Retry button to focus.

![TV error and empty message together](screenshots/ui-report/UI-04-tv-error-and-empty.png)

**File:** `client/src/tv/pages/TvOttBrowse.tsx`.

**Suggested fix:** on error, show the error and a focusable Retry button, and hide the empty message.
Related audit items: HUI-081, HUI-063.

**Fixed (12 Dec 2026):** the catalog failure has its own state: "Could not load videos." with a focusable **Retry**; the empty line and the second (video-settings) error are hidden while it is shown. Download/offline messages no longer share the catalog's Retry.

![After: TV Browse with the catalog failing](screenshots/ui-report/UI-04-tv-browse-after.png)

## UI-05 · Medium · TV Home silently loses its subject tiles

**What's wrong:** when the catalog request fails, TV Home throws an unhandled promise rejection
(`TvHome.tsx:20 → fetchTvOttCatalog → fetchStudentOttCatalog`). No error is shown. Only the two fixed tiles
remain, so the screen looks like a school with no subjects.

![TV Home with only the two fixed tiles](screenshots/ui-report/UI-05-tv-home-two-tiles.png)

**Files:** `client/src/tv/pages/TvHome.tsx`, `client/src/tv/lib/tv-ott.ts`.

**Suggested fix:** catch the failure and show an error with a focusable Retry. Related audit item: HUI-063.

**Fixed (12 Dec 2026):** the error now has a focusable **Retry** that reloads the subject tiles (checked: Retry clears the error once the catalog loads).

![After: TV Home with the catalog failing](screenshots/ui-report/UI-05-tv-home-after.png)

## UI-06 · Medium · Empty "Quick actions" section

**What's wrong:** the super-admin dashboard shows a "QUICK ACTIONS" heading with nothing under it (desktop and
phone).

![Empty Quick actions section](screenshots/ui-report/UI-06-empty-quick-actions.png)

**File:** `client/src/pages/super-admin-dashboard.tsx`.

**Suggested fix:** hide the heading when there are no actions, or show the actions' own loading/error state.

**Fixed (12 Dec 2026):** the heading shows only when the signed-in operator can open at least one of the five actions (checked with an operator who has none).

## UI-07 · Low · Progress-ring label off-centre

**What's wrong:** on each subject card the "0%" sits at the top-left of the progress ring instead of in its
centre.

![Ring label off-centre](screenshots/ui-report/UI-07-ring-label-offcentre.png)

**File:** `client/src/components/learning-ecosystem/SubjectJourneyCard.tsx`.

**Suggested fix:** centre the label inside the ring container (`absolute inset-0 grid place-items-center`).

**Fixed (12 Dec 2026):** the inner circle centres its label (`display: grid; place-items: center` in `learning-ecosystem.css`); measured offset 0 px / 0.4 px.

![After: ring label](screenshots/ui-report/UI-07-ring-after.png)

## UI-08 · Medium · Controls with no accessible name

**What's wrong:** on the student dashboard, the study-calendar previous/next buttons are icon-only with no
name, and the date field has no label. Screen readers announce "button" and "edit text" with no purpose. The
super-admin toast close button also has no name. (Found by a DOM check; the image marks the controls.)

![Unnamed calendar controls](screenshots/ui-report/UI-08-unnamed-calendar-controls.png)

**Suggested fix:** add `aria-label`s: "Previous month", "Next month", "Choose date", "Dismiss notification". No
visual change.

**Fixed (12 Dec 2026):** added "Previous month", "Next month", "Choose date" and "Dismiss notification" (the last on the shared toast close button); icons are `aria-hidden`.

## UI-09 · Low · Error toast covers the header on phones

**What's wrong:** at 375 px the red error toast sits over the logo and the menu, hiding navigation while it is
shown.

![Toast over the header at 375 px](screenshots/ui-report/UI-09-toast-over-header-375.png)

**Suggested fix:** on small screens, show toasts at the bottom, above the tab bar.

**Fixed (12 Dec 2026):** below 768 px toasts sit at the bottom, above the tab bar and the safe-area inset; the empty toast area no longer blocks clicks. Measured at 375 px: toast 662–724 px, tab bar from 742 px, header ends at 57 px.

![After: error toast at 375 px](screenshots/ui-report/UI-09-toast-375-after.png)

## UI-11 · High · Brand green fails minimum text contrast

**What's wrong:** the brand green is used as a button fill behind white text, and as a text colour on white.
Neither reaches 4.5:1.

![White on green: student navigation](screenshots/ui-report/UI-11a-green-nav-pill.png)
![White on green: super-admin sidebar](screenshots/ui-report/UI-11b-green-sidebar-button.png)
![Green text on white: learning-path progress](screenshots/ui-report/UI-11c-green-text-on-white.png)

**Measured:** white on `#00a86b` **3.1:1** ("My Programs"); white on the `#019a64` gradient **3.6:1**
("Dashboard"); `#00a86b` text on white **3.0:1** ("0%").

**Suggested fix:** add one darker accessible shade of the brand green to the theme tokens. Use it for text on
green fills and for green text. Keep the current green for large or decorative use.

**Fixed (12 Dec 2026):** new token `--brand-emerald-strong` (#007a4d, 5.4:1 on white) with hover #006b44. Every green text use (51) and every white-on-green fill (nav pill, `secondary` button and badge, sidebar active item, OTT/learning-path/quiz buttons) now uses it; the original green stays for decoration. Not changed: the theme tokens `--secondary` (light) and `--primary` (dark theme), which are still #00a86b.

## UI-12 · Medium · Sidebar section labels too small and too faint

**What's wrong:** "OVERVIEW" and "SYSTEM" are 10 px, `#606b7b` on `#0a1c34`, measuring **3.2:1**. The
"Platform owner" badge is also 10 px (4.0:1).

![Sidebar labels](screenshots/ui-report/UI-12-sidebar-labels-10px.png)

**Suggested fix:** raise the labels to 11–12 px and lighten the colour to at least 4.5:1 on the navy.

**Fixed (12 Dec 2026):** section labels are 11 px at 60 % white (6.3–7.1:1 across the sidebar gradient, was about 3.2:1); "Platform owner" is 11 px slate-600.

## UI-13 · Low · Heading level skipped

**What's wrong:** the learning-paths page goes straight from `h1` ("Student's learning path") to `h3`
("Abacus mastery roadmap"). Screen-reader users navigating by headings lose the page structure (WCAG 1.3.1).

![h1 followed by h3](screenshots/ui-report/UI-13-heading-skip.png)

**Suggested fix:** make the section titles `h2` and keep their current visual style.

**Fixed (12 Dec 2026):** the roadmap title is now `h2`. Measured order: h1 → h2 (roadmap) → h2 (Your subjects) → h3 (subject cards).

## UI-14 · Low · Footer text too faint on the registration page

**What's wrong:** "© 2026 Viswam Edutech. All rights reserved." uses 50 % white on a gradient, measuring a
median **3.7:1**.

![Footer contrast](screenshots/ui-report/UI-14-footer-contrast.png)

**Suggested fix:** raise to at least 70 % white.

**Fixed (12 Dec 2026):** the footer is now 70 % white (`AuthSplitLayout.tsx`, shared by the sign-in and registration pages); measured 5.9:1 on the rendered gradient.

![After: registration footer](screenshots/ui-report/UI-14-footer-after.png)

## UI-15 · High · Abacus poster covers the teacher Overview — fixed

**What's wrong:** on the web teacher portal, the Overview tab shows the Abacus product poster at full size and
semi-transparent, on top of the stat cards, the tab bar and the banner. Under it the program tiles ("Abacus",
"Mathematics Workbook", …) run into each other with their icons out of place. A teacher lands on this screen
right after signing in.

![Teacher Overview with the poster over the page](screenshots/ui-report/UI-15-teacher-overview-overlap.png)

**Cause:** the web Overview tab embeds the app-style home built for the desktop and mobile app
(`TeacherPortalHome.tsx` line 431 → `TeacherHomeMobile` → `StreamingDashboardShell`). Its layout rules (193
in `client/src/styles/mobile-app.css`) only apply under the `viswam-desktop-app` class, which is set only
inside the app (`client/src/lib/desktop-app-shell.ts` line 65). On the normal website the posters and tiles
render unstyled, so the Abacus poster (`client/public/products/abacus.png`) shows at its natural size.

**Files:** `client/src/components/teacher/TeacherPortalHome.tsx`,
`client/src/components/desktop/teacher/TeacherHomeMobile.tsx`,
`client/src/components/desktop/StreamingDashboardShell.tsx`, `client/src/styles/mobile-app.css`.

**Suggested fix:** either give the web Overview its own layout instead of the app home, or apply the
streaming-dashboard styles on the web too (not only under `viswam-desktop-app`), then re-check the teacher
Overview at desktop and phone widths.

**Fixed (11 Dec 2026):** the tile, poster and banner rules now also apply under a web-only class
(`vd-streaming-web`) that the shell sets only outside the desktop app, with the light tokens they need; the web
teacher Overview uses the shell's `embedded` mode (as the school-admin Overview already did), which also removes
a duplicate logo and sign-out icon. The desktop app keeps its existing rules. Checked at 1280 px and 375 px (no
horizontal scroll) for the teacher and school-admin Overview.

![Teacher Overview after the fix](screenshots/ui-report/UI-15-teacher-overview-after.png)

**How captured:** local build, QA teacher account, 1280×800, API reachable; the account name is masked.

---

**Not included:** UI-10 of the internal review (role pages opening for the wrong role) is the audit's
HUI-012 and is left out here. Style opinions (font choice, card nesting, glow effects) are not defects and
are not listed. Expo / native mobile screens and the Electron desktop window were not reviewed in this pass.
