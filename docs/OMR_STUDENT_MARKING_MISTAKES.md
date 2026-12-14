# How children mis-fill OMR sheets, and what the scanner does about it

Written 11 Dec 2026 from the 31 real photos in `tmp/omr-real-photos/` (one class, test OT-1, 80 questions).
Each photo is a **different student's sheet**: the names, roll numbers and answer patterns differ.
Only photo 00000003 (roll 10) has a checked answer key (`manual-ground-truth.json`; all 80 answers and the
roll re-checked by eye 11 Dec). The scanner read that sheet 80/80 with the right roll.

How this was checked: `backend/scripts/omr/evaluate_photo_batch.py tmp/omr-real-photos <out>` with the
current scanner, then crops of the corrected sheets (`tools/qa/q_montage.py`, `tools/qa/roll_montage.py`,
run from the folder that holds `<out>` as `omr-baseline/`) were checked by eye. Evidence images:
`docs/screenshots/omr-mistakes/`.

## Correction to the audit (OMR-02, OMR-03)

The audit's "31 photo variants, same sheet → 31 distinct answer maps and roll values" and "photos
#03/#06/#31, same physical sheet … roll 10, 50, 003" compare **different children**: #03 is Hema (roll 10),
#06 is Pinky (roll 50), #31 is Yamini (roll 003). Different answers and rolls are expected, so those
numbers say nothing about whether one sheet scans the same twice. That question is still open and still
needs several photos of **one** sheet. OMR-04 (confidence 0.78 on every photo) is confirmed: all 31 scored
exactly 0.78.

## The list

"Seen" counts are from the 31 sheets. "Today" is what the current scanner does with it.

| # | Mistake | Seen | Example | Today | Risk | What it should do |
|---|---|---|---|---|---|---|
| 1 | **Two or more bubbles filled** for one question | 71 questions on 24 sheets | 21 Q4 (A, B, C), 09 Q5 (B, D) | Marked `multi`, listed in `multiMarkedQuestions` | Low: every one checked by eye was a real double fill | Keep. Show these to the teacher as "two answers — no mark" |
| 2 | **Changed answer**: first bubble only circled/outlined, second filled | 06 Q38 | B outlined, D filled, scribble beside | Read as `multi` [B, D] | Child loses a mark they meant to give | Hollow ring next to a solid fill → teacher review with the solid one suggested |
| 3 | **Tick ✓ instead of filling** | 06 Q13, Q58 | Q58: clear tick on C | Q58: **silently blank**. Q13: tick on B read as B, conf 0.98 | Same mark counted on one question and dropped on another | Any tick → teacher review, never silent blank |
| 4 | **Cross ✗ on a bubble** | 06 Q35 | ⊗ on C | Read as C (conf 0.70), no review | A cross often means "cancel"; may give a wrong answer | Cross → teacher review |
| 5 | **Only a dot / pen touch** inside a bubble | 05 Q39, 06 Q13 (C) | small dot in C | **Silently blank** (conf 0.25, not in `uncertain`) | Child's answer dropped without anyone seeing | Dot alone on a question → review; dot beside a full fill → ignore |
| 6 | **Hollow / doughnut fill** (ring darkened, white centre) | 06 Q32, 21 Q69 | 21 Q69 B and C | Counted as filled | Usually right, but mixes with #2 | Review (decided 11 Dec): a lone circled/hollow bubble may be a choice or a cancelled answer, so the teacher decides rather than the scanner guessing |
| 7 | **Half-filled or light arc** (started, stopped) | 03 Q2 (C), Q79 (D) | faint arc on C | Ignored, the full fill wins | Correct on these | Keep |
| 8 | **Ink outside the circle / stray line touching the next bubble** | 03 Q80 | pen stroke over the D bubble; B filled | Ignored, B read | Correct here | Keep. Add a test with ink bridging two bubbles |
| 9 | **Smudge or ink trail** running down into the next rows | 22 roll box | wet ink tails under both roll digits | Read 11 (correct) | Could create a false digit on another sheet | Keep a regression photo of this |
| 10 | **Bubbled roll ≠ handwritten roll** | **4 of 31 sheets** | 07: wrote 41, bubbled 30 · 21: 49 vs 38 · 30: 42 vs 41 · 18: 002 vs 012 | Scanner reads the bubbles correctly; handwriting is not read | **Highest:** marks go to another real student with no warning | Teacher confirms roll on a crop of the roll box (handwriting + bubbles) beside the matched name; warn when two sheets in a batch decode to the same roll |
| 11 | **Different roll lengths / leading zeros** in one class | 2-digit "09", 3-digit "008", 10-digit "0000000001" | 12, 13, 19 | Returned as bubbled; roster match is exact text (`normalizeRosterRoll` only trims/uppercases, and roster upload says "keep leading zeros") | Students not found in the roster, or matched to the wrong one | Match numerically when both sides are digits ("008" = "8" = "0000000001"→"1") |
| 12 | **Questions left blank** | 36–80 answered per sheet | 07: 36 answered | `skippedQuestions` | None (real blanks) | Keep |
| 13 | **Sheet photographed sideways or small** | 02, 05, 19, 22, 32 (landscape, 1600×717) | 32 | Auto-rotated; 32 Q75 shows all four bubbles "partial" (grid off) and goes to `uncertain`; Q50 also all "partial" but is answered C | A shifted grid gives a confident wrong answer | All-four-partial → review, not an answer |
| 14 | **Programme / test-name bubble missing or doubled** | 07 | `program-review-required` | Flagged for review | Low | Keep |

Not seen in these 31 sheets but common, so worth test photos: pencil instead of pen; an erased bubble that
is still grey; correction fluid over a bubble; a fold, crease or shadow across a row; answers written in the
margin; marks in questions 81–100 on an 80-question test; a torn corner marker.

## What this means for the open OMR rows

- **OMR-02 / OMR-03:** the audit's evidence is not valid (different students). Re-test needs 3–5 photos of
  **one** filled sheet (angles, lighting) plus its key. Rows #10 and #11 above are the real roll problems found.
- **OMR-04:** confirmed. Confidence must come from the marks themselves, so that #3, #4, #5 and #13 show as
  low confidence / review instead of a flat 0.78.
- New, from this list (report only until approved): #3 and #5 silent blanks, #4 cross read as an answer,
  #10 roll confirmation, #11 leading-zero roster match.

## Changes made 11 Dec (local, approved "Fix OMR mistakes now")

| # | Change | Where |
|---|---|---|
| 3, 4, 5, 6 | A mark the shape check rejects (tick, cross, dot, scribble, hollow ring, too-small dot) becomes `uncertain` with the marked option as `candidate`, never a silent blank. A heavy tick drawn through the centre (06 Q13) now also counts as a tick: circularity < 0.40 with solidity < 0.75 (every real fill on the 31 sheets is ≥ 0.49 / ≥ 0.83) | `omr/scanner.py` shape gate + area gate |
| 4, 6, 13 | The "ink crosses the bubble edge" pass no longer turns a shape-rejected mark, or ink on a grid that missed the bubbles, back into an answer; it sends it to review (`q<n>-ink-not-a-fill-review`) | `omr/boundary_marks.py` `reconcile_boundary_marks` |
| 2 | One solid fill plus circled/hollow bubbles → review with the solid one suggested (`q<n>-changed-answer-review`) | `boundary_marks.changed_answer_candidate`, `scanner.py` |
| OMR-04 | Flat 0.78 cap removed; low-res photos ×0.95, and −4 % per question sent to review (max −50 %). Heuristic, **not calibrated**: only one sheet has a checked key. Most clean sheets now score 0.92–0.95 (were 0.78); the only threshold that uses it (`scanLooksProblematic` < 0.75) flags no fewer sheets than before | `scanner.py` |
| 11 | "8" = "08" = "008" = "0000000008" when matching the roster, finding duplicates in a batch, and checking already-scanned rolls; the roll is stored as bubbled. Side effect (deliberate): a roster upload with both "8" and "08" in one class/section is now rejected as a duplicate | `services/omrRoster.js` `rosterRollKey`, `controllers/omrController.js` `omrRollQuery`, mobile `omrRollKey` |

Any `uncertain` question already sends the scan to `NEEDS_REVIEW` (`omrJobController.js`), so these reach the teacher.

**Result on the 31 sheets** (before → after): sheet 03 still 80/80, roll 10; no answer on any sheet changed to a
different option. 9 questions moved to teacher review: 05 Q39 (dot), 06 Q32 (hollow ring), Q35 (cross), Q38 and
Q75 (circled + filled), Q58 (tick), 21 Q69 (doughnut + solid), 32 Q48 and Q50 (sideways low-res photo, grid
off the bubbles — those two answers were probably right and now cost the teacher one tap). Each of the 9 carries a `candidate` (the suggested option) that matches what is on the paper. Re-run on the committed code (6adfeb3 + doc fix) gave the same 9. Confidence now
ranges 0.737–0.949 instead of 0.78 everywhere; the two worst sheets (06, 32) score lowest.

Not changed: #10 (bubbled roll ≠ written roll) cannot be caught by the scanner, which doesn't read handwriting.
Duplicate rolls in a batch and against saved results were already blocked, and now also catch "8" vs "008".
A roll-box crop on the review screen would let the teacher compare, but that is new UI and not built.

Checks: `pytest omr/tests` 70 passed, 2 failed (the known missing fixture photos); new
`omr/tests/test_mark_review.py` (4). `npm test` 13/13 incl. new `tests/omrRollMatch.test.mjs`. Mobile tsc 93
errors, same as before; none new in the changed files.

## Follow-up 11 Dec ("More OMR first")

- **Heavy tick (#3):** `bubble_shape.classify_with_shape` adds the rule above. Re-run of the 31 sheets: only
  06 Q13 changed (→ review, suggested B); sheet 03 still 80/80. Tests: `test_mark_review.py` heavy tick vs the
  rough scribbled fill on 05 Q23.
- **Teacher sees the decisions (#2–6, #13):** the captured-sheet card in `TeacherOmrScannerScreen.tsx` shows
  "N questions need your decision: Q58 (looks like C)…", the answer grid marks those rows in red with
  "maybe C", and Submit asks "Questions still need your decision — Submit anyway?" (same pattern as the
  existing test-name prompt). Choosing any option clears a question. Helper: `scanner/unsureQuestions.ts`
  `pendingDecisions`.
- **Roll written vs bubbled (#10):** every scan now returns `rollRegion` (from the template), and the card shows
  a close-up of the roll box, handwritten digits above the bubbles (`scanner/RollBoxPreview.tsx`), so the
  teacher can spot "wrote 41, bubbled 30".
- Found while doing this: `scanner/BatchReview.tsx` is not used anywhere (dead code); left untouched.
- Not checked on a phone yet: layout of the close-up and the red hints.
