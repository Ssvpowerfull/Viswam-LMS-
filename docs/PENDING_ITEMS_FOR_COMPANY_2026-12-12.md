# SkillHour — Open Items: What We Need

**Build:** branch `v2-testing` (local QA copy) · **Date:** 12 December 2026

## Summary

All code fixes that can be completed and tested in our local QA setup are done. **16 items are still open.** None of them can be finished without something from your side: an approval, an input, or a test on real hardware. A further **32 items are fixed in code** but, under the agreed tracker rules, can only be marked Done after a check on a real device or a staging environment.

| Waiting for | Items | Count |
|---|---|---|
| Your approval | NEW-SEC-02, NEW-SEC-03, NEW-SEC-04, NEW-SEC-05, NEW-DEV-01, NEW-CAST-01 | 6 |
| A real HTTPS domain for the API | HUI-018, HUI-020, HUI-021, HUI-022 | 4 |
| 3–5 photos of one OMR sheet | OMR-02, OMR-03, OMR-04, OMR-05 | 4 |
| A test on a real phone and TV (volume while casting) | V-01, V-S03 | 2 |

## 1. Please approve (6)

These were found during the work and are outside the audit report, so we have not changed them without your approval.

| ID | What we found | Why it matters |
|---|---|---|
| NEW-SEC-02 | The server falls back to a fixed sign-in secret (`'your-secret-key'`, 20 places) when its secret setting is missing. | If the setting is ever missing, anyone could create a super-admin sign-in. |
| NEW-SEC-03 | A super-admin username and password are written in the source code, checked before the database, and re-created on every server start. | Anyone with the code has a master login. |
| NEW-SEC-04 | Live secrets are stored in the code: a Gemini API key and three MongoDB Atlas connection strings with passwords. | These should be changed (rotated) and removed from the code. |
| NEW-SEC-05 | Seed scripts contain a fixed super-admin email and password; running them creates or resets that account. | Running a seed on any database opens that account. |
| NEW-DEV-01 | The `seed:all` script fails on an empty database because it never sets the now-required username. | Developers cannot set up a fresh database with it. |
| NEW-CAST-01 | Found in the 11 Dec Android TV test: when casting, the TV always starts at 0:00 and the phone keeps playing its own copy. | Phone and TV are out of sync during casting. |

**Question:** may we fix these six? For NEW-SEC-04, someone with access to the Gemini and Atlas accounts must also issue new keys and passwords.

## 2. Please provide a real HTTPS domain for the API (4)

HUI-018 (desktop app), HUI-020 (TV app), HUI-021 (mobile app) and HUI-022 (web app) are fixed in code: the production builds now refuse plain-HTTP API addresses and use the placeholder `https://api.your-domain.com`.

**Question:** what is the real API domain, and is its HTTPS certificate in place? We will replace the placeholder everywhere at once and test on staging.

## 3. Please send photos of one OMR sheet (4)

OMR-02 to OMR-05 (same-sheet stability, roll-number matching, confidence calibration and speed) need **3–5 photos of the same filled OMR sheet**, taken with different phones or lighting, plus its answer key. The photos from the audit were 31 different students, so they cannot show whether the same sheet scans the same way twice.

**Question:** can you send such a set? Partial fixes are already in place (roll numbers with leading zeros now match; confidence is graded instead of capped at 0.78).

## 4. Please test on a real phone and TV (2)

V-01 and V-S03: during casting, the phone's volume keys and the TV remote should control the TV's volume. This was agreed with you on 11 Dec and only needs confirming on real hardware.

## 5. Fixed in code, waiting for a device or staging check (32)

These include casting (C-01 to C-03), audio (AUD-01 to AUD-05), native mobile (NEW-MOB-01 to NEW-MOB-03), OMR-01 and 21 others. Each tracker row says what to check. They become Done once checked on a real device or staging.

## 6. One check on production, by someone with access (1)

**S-5:** check whether the production storage bucket serves video files without signed links. Steps are in the status and security report. We do not send requests to production from the QA setup.

## 7. Closed with no change (3)

- **HUI-084** and **HUI-S03:** checked in the code; the reported behaviour does not happen.
- **APX-03:** reviewed; no defect.

## 8. Smaller follow-ups we found (6)

Not in any earlier report. We plan to fix these next unless you say otherwise.

1. The board filter on the teacher side (`routes/teacher.js`) still needs checking.
2. New students are saved with only the first board.
3. CSV import of Abacus students with the `ABACUS_LEVEL1` code has not been tested.
4. A documentation generator (`gen_docs.py`) still refers to the removed `server.js`.
5. The video stream response still includes the file's internal `/uploads` path (the file itself is already blocked).
6. Deleting an OTT video does not yet delete its thumbnail and subtitle files.
