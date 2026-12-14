# Phase 2 — the audit's errors, explained in plain words

Source: *SkillHour Consolidated QA Audit Report* (7 Dec 2026), the "five company requirements" part.
Phase 2 has **32 rows** in our tracker. The Codex copy of the docs counts 28 because it keeps OMR as one row
(OMR-01); we split the OMR findings into five (OMR-01…05). The audit items are the same.

For each error: **what goes wrong**, **why it matters**, **what we will do**. "Needs a decision" means the
company must tell us what the product should do before we can call it fixed. "Needs a device" means it can only
be proven on a real phone or TV, not in a browser.

---

## Requirement 1 — Fake (hardcoded) data shown as if it were real · 12 rows

The common pattern: when the server call fails, the screen quietly fills itself with made-up sample data
instead of saying "couldn't load". A user cannot tell the fake data from real data.

| ID | What goes wrong | Why it matters | What we will do |
|---|---|---|---|
| HUI-001 | Learning Paths: if loading fails, the student sees fake subjects "Mathematics" and "Physics"; clicking them opens pages for subjects that don't exist. | Student thinks the content is there; dead-end pages. | Show "couldn't load your subjects" with a Retry button. |
| HUI-002 | Subject page: on failure it shows "Sample Subject", demo text and a fixed 4.5★ rating. | Missing content looks real; the rating is invented. | Show an "unavailable" state; no fake rating. |
| HUI-003 | Admin → Classes: on failure it lists invented classes, teachers, timetables and counts. | An admin could act on classes that don't exist. | Empty list + error message + Retry. |
| HUI-004 | Admin → Teachers: on failure it lists invented staff with names, emails, phone numbers. | Admin may contact or trust fake staff records. | Empty list + error message. |
| HUI-005 | Practice Tests use a fixed user id `user-1` for every student's attempts. | Attempts can be saved against the wrong person. | Use the signed-in student; the server checks the attempt belongs to them. |
| HUI-013 | Student dashboard shows "Questions Solved 0", "Rank #0" without ever asking the server. | Every student always sees zero — looks like a bug or demotivates them. | Load the real numbers, or show "—" until they exist. |
| HUI-015 | Learning Paths header: if sign-in check fails it shows "Student" / student@example.com. | A fake identity on screen. | Show "please sign in again" instead. |
| HUI-033 | AI Content Studio always sends board "CBSE", even for a State-board book. | Generated content follows the wrong syllabus. | Send the board of the book the user picked. |
| HUI-036 | AI-generated PDFs are always recorded as "1 page", whatever their length. | Wrong records/reports. | Count the real pages (or leave it blank). |
| HUI-067 | The exam-questions CSV template contains two sample maths questions. Uploading the template unchanged adds them to a real exam. | Fake questions in a live exam. | Template becomes headers only (same fix we did for the user CSVs in Phase 1). |
| HUI-099 | Old Key Points without priority info are shown as "Medium importance / Important for exams". | Old content looks rated when it never was. | Show no badge when the information doesn't exist. |
| HUI-103 | OTT monthly download meter can show 0 B even when videos were downloaded this month. A download is counted once, in the month it was first allowed, not each time it is downloaded. | Schools may see a wrong quota. **Needs a decision:** does the quota count *permissions* or *actual downloads* per month? | After the decision: count the agreed thing, and tell "no data" apart from a real 0. |

## Requirement 2 — Casting to a TV · 6 rows · needs a device

| ID | What goes wrong | Why it matters | What we will do |
|---|---|---|---|
| C-01 | On iPhone/iPad the Cast button doesn't work the first time: our own button sits on top of Google's and blocks the first tap that iOS requires. | iOS users can't cast at all until they find a workaround. | Let the first tap reach the real Cast button (Google's documented flow). |
| C-02 | Casting a *downloaded* video: the phone serves the file to the TV, but when the player screen closes, the phone stops serving it — the TV goes black. | Cast stops as soon as the user leaves the player. | Keep serving while the TV is connected; stop on disconnect. |
| C-03 | If the TV fails to load the video, nothing is shown — the TV just stays idle/black. | User doesn't know what happened. | Show an error with a Retry button. |
| S-01 | On Android we only support Google Cast. Some Samsung and LG TVs only support Miracast/Smart View, so they never appear. | **Needs a decision:** which TV brands/models must work? | Either list the supported TVs, or add screen-mirroring for those models. |
| S-02 | Video links expire after ~4 hours; reconnecting reuses the expired link, so playback fails. | Long sessions or reconnects break. | Get a fresh link before retrying/reconnecting. |
| S-03 | The website and Windows app have no Cast button at all (and secure videos block it on purpose). | **Needs a decision:** should web/desktop cast, or is casting mobile-only? | Add it if required, otherwise document "mobile only". |

## Requirement 3 — Volume and audio · 4 rows · needs a device

| ID | What goes wrong | Why it matters | What we will do |
|---|---|---|---|
| V-01 | Our mobile/Android-TV video player has no volume or mute button (only phone/remote hardware keys work). | Users with no easy hardware key can't mute; accessibility. **Needs a decision:** add on-screen volume, or rely on hardware keys. | Add accessible volume/mute, or document hardware volume. When casting, show TV volume separately from phone volume. |
| V-S01 | Abacus bead sounds take over the phone's audio and can stop the user's music/other audio. | Annoying; differs by phone. | Let the sounds mix/duck instead, and give audio back when leaving Abacus. |
| V-S02 | The audio player has no rule for phone calls, silent mode, lock screen or background playback. | **Needs a decision:** should audio continue in the background/lock screen? | Configure exactly the agreed behaviour. |
| V-S03 | While casting, the phone's volume keys may not change the TV volume on some phones/TVs. | Users can't control TV volume from the phone. | Test on real devices; add a TV-volume control only if needed. |

## Requirement 4 — TV remote (D-pad) navigation · 5 rows

| ID | What goes wrong | Why it matters | What we will do |
|---|---|---|---|
| AUD-01 | OTT Browse: the remote assumes 4 columns and 1 button per card, but the screen shows a different number of columns and up to 3 buttons per card. Arrow keys jump to the wrong place or skip buttons. | Some buttons can't be reached with a remote. | Move focus based on where items really are on screen. |
| AUD-02 | Home and Downloads: same problem with 3 columns; download cards have 2 buttons. | Same. | Same fix. |
| AUD-03 | The Logout button in the header can't be reached properly; pressing an arrow on it jumps back to the first item. | Users can't sign out with the remote. | Include the header and bottom bar in remote navigation. |
| AUD-04 | When the video player opens, the page behind it still reacts to arrow/OK keys — OK can press a hidden button. | Wrong actions while watching. | Freeze the page while the player is open; return focus to the card on close. |
| AUD-05 | Back key: the app frame and the player both react to the same press. | Back may exit two levels at once. | Only the top-most screen handles Back. |

## Requirement 5 — OMR (answer-sheet) scanning · 5 rows (Codex: 1) · needs a device + real sheets

| ID | What goes wrong | Why it matters | What we will do |
|---|---|---|---|
| OMR-01 | The camera screen turns green and says "Sheet locked – capturing…" as soon as it sees a sheet shape, even when it isn't actually ready. | Teacher thinks the scan is good when it isn't. | Show separate steps: sheet found → aligned → ready → capturing; green only when really ready. |
| OMR-02 | Photos of the *same* sheet give different answers: the audit took 31 photos and got 31 different answer sets (bubble positions drift up to ~21 px). | Wrong marks. This is the most serious OMR problem. | Check the alignment against the template; reject/flag a scan that isn't aligned instead of grading it. |
| OMR-03 | Roll number read as 10, 50 and 003 for the same sheet. | Marks go to the wrong student. | Read the roll-number grid on its own; if unsure, ask for review instead of guessing. |
| OMR-04 | Confidence is always 0.78, for good and bad scans alike. | The number is meaningless, so it can't warn anyone. | Calculate confidence from real alignment/mark quality, then calibrate on labelled sheets. |
| OMR-05 | A scan takes ~7 s (once 37 s); the 2–3 s target was never measured on a phone. | Slow for a class of 40. | Time each stage, then speed up only the slow ones. |

---

## Before we start Phase 2, we need from the company

1. ~~**HUI-103**~~ **Answered:** count **actual downloads**.
2. ~~**S-01** — Which TV brands/models must casting support?~~ **Company answer 11 Dec:** all brands — per-brand routes in [TV_BRAND_SUPPORT.md](TV_BRAND_SUPPORT.md).
3. ~~**S-03**~~ **Answered:** no website exists (product = Windows app + mobile); **both must cast**.
4. **V-01** — On-screen volume/mute in the player: required, or hardware keys are enough?
5. ~~**V-S02**~~ **Answered:** no — audio stops once the app is closed.

**Testing note:** we can fix and prove Requirements 1 and 4 in the browser here. Requirements 2, 3 and 5 need a real
iPhone, an Android phone, a Cast TV (and a Samsung/LG for S-01) and printed answer sheets; until then their
proof is marked [DEVICE] in the tracker.
