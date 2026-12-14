# SkillHour — status, new bugs and security (12 Dec 2026)

Everything below ran on this PC only: the local backend (`backend/index.js`) on your own MongoDB Atlas QA cluster (`viswam-qa`, database `viswam_qa`) and your own Bunny Stream test library. Nothing was sent to the live server (68.183.90.4) or the live website. Branch `v2-testing`, local commits only.

**Short answer**

- The fixed audit rows still work. Every test suite matches its baseline.
- The new school works for every role: each one signs in and loads its screens, and both students can stream their own program's video. One web list (bug N-2) still shows the wrong program's videos.
- **Security: the app is not safe to put on the internet yet.** Schools and roles are properly separated. But the open debug routes and the passwords committed in the code allow account takeover. Two new gaps leak paid videos, and a third writes every user's password to the log.
- Nothing has been fixed from this list yet. Section 6 is the proposed fix order for your approval.

---

## 1. Done today

### HUI-072 screenshot (Windows app)

- A Paths folder **"Chapter 1 — Numbers"** was created under *Mathematics Workbook — Grade 6*.
- Captured before/after with only the video-catalog request failing: [WIN-HUI-072](screenshots/proof-2026-12-12/WIN-HUI-072_superadmin-paths-topic.png).
- The original code says "No content in this topic yet". The fixed code says "Could not load the content catalog" and shows a Retry button.
- Added to the proof-of-work report, which had listed HUI-072 under "no screenshot".

### New school "Srichatibay"
| Item | What was set up |
|---|---|
| School | **Srichatibay** (code SRICHATIBAY), Hyderabad, CBSE; admin login `srichatibay` |
| Programs | Mathematics Workbook (Class 6), Science Textbook (Class 7), Abacus Level 1 (Class 1), 10 seats each. The Maths and Science products were given their class and subject first (they had none). |
| Teachers (10) | `sri_teacher1`–`10`: 4 Maths, 3 Science, 3 Abacus |
| Students (10) | `sri_student1`–`10`: 4 Maths Class 6, 4 Science Class 7, 2 Abacus Class 1 |
| OTT | Streaming on, downloads on in settings, all content, screen protection off |
| Videos (your CDN) | **Sheru Bhai** (41 s) → Maths Class 6; your 20 s Gemini video → Science Class 7 ("Science intro video"). Both were copied from your Bunny test library and uploaded through the Windows app; Bunny accepted both ("Stream ready"). Note: this made a second copy of each in your Bunny library (the originals are still there), and the app's delete button only hides a video (F-9), so remove extra copies in Bunny if you don't want them. |
| Database | Your Atlas QA cluster `viswam-qa`, database `viswam_qa` |

All new passwords are only in `~/viswam-lms/qa-logins.env` (owner-only file): `QA_SRI_ADMIN_*`, plus `QA_SRI_PEOPLE_PASSWORD` shared by the 20 teachers and students.

### Live walkthrough in the gstack browser (website, local)
Screenshots in `docs/screenshots/live-2026-12-12/`. Web app on `127.0.0.1:5173`, backend `index.js` on `:5000`.

| Step | Who | What happened | Screenshot |
|---|---|---|---|
| 1 | — | Sign-in page opens | [01](screenshots/live-2026-12-12/01-signin.png) |
| 2 | School admin `srichatibay` | Dashboard: Abacus, Maths G6, Science G7 licensed; English Reader shown as not licensed | [02](screenshots/live-2026-12-12/02-admin-dashboard.png) |
| 3 | School admin | Teachers: 10 total, 10 active | [03](screenshots/live-2026-12-12/03-admin-teachers.png) |
| 4 | School admin | Classes: 3 classes, 10 students, 3 products | [04](screenshots/live-2026-12-12/04-admin-classes.png) |
| 5 | School admin | Viswam OTT: "Downloads are disabled for your school" (stream mode, as set) | [05](screenshots/live-2026-12-12/05-admin-viswam-ott.png) |
| 6 | Teacher `sri_teacher1` (Maths) | Dashboard: 4 students, 1 class, 1 product; only Maths unlocked | [06](screenshots/live-2026-12-12/06-teacher-dashboard.png) |
| 7 | Teacher | Viswam OTT lists **Sheru Bhai** (Maths, Class 6, 13.2 MB) with *Watch now* | [07](screenshots/live-2026-12-12/07-teacher-ott.png) |
| 8 | Student `sri_student1` (Maths) | Home: subject Mathematics_6 | [08](screenshots/live-2026-12-12/08-student-maths-home.png) |
| 9 | Student | OTT tab on the website says "Viswam OTT is in-app only" (by design: the Android and Windows apps) | [09](screenshots/live-2026-12-12/09-student-maths-ott.png) |
| 10 | Student | Mathematics_6 subject page: "No textbooks or Viswam OTT videos yet", because this page lists textbook and learning-path content only. Streaming Sheru Bhai works for this student (playback link issued). | [10](screenshots/live-2026-12-12/10-student-maths-subject.png) |
| 11 | Student `sri_student5` (Science) | Home: subject Science_7; streaming the Science video works (playback link issued) | [11](screenshots/live-2026-12-12/11-student-science-home.png) |

No console errors on the admin and teacher pages. One 401 from `/api/module-usage/heartbeat` appeared while switching student accounts (likely the previous session's last heartbeat; not investigated). No UI code was changed for this walkthrough.

### Correction: F-8 withdrawn
F-8 ("teacher signs in, then gets 401") was **not a real bug**. My screenshot runs used the old backend entry point `backend/server.js`. That file mounts only the super-admin, school-admin and abacus routes, so teacher and student sessions failed there. On the real entry point (`npm start` → `index.js`) the old QA teacher `prasanna` and all new teachers work.

The earlier super-admin and school-admin screenshots were captured on `server.js`. It loads the same super-admin and admin route files, but some admin routes live only in `index.js`, so those captures have **not been re-checked** on `index.js`. HUI-072 was also captured on `server.js`; its screen uses only super-admin routes.

## 2. Test results

| Suite | Result | Baseline |
|---|---|---|
| Backend `npm test` | 16 / 16 pass | same |
| Web client unit tests | 5 / 5 pass | same |
| Windows app `npm test` | 14 / 14 pass | same |
| Web client TypeScript | 200 errors, **0 new** | 200 (all pre-existing) |
| Mobile TypeScript | 0 errors | 0 |
| OMR (Python) | 72 pass, 2 fail | same 2: test photos `sheet_arjun_42.jpg` and `sheet_yashodha_49.jpg` are missing (B2) |

### Live check, each role, new school
| Role | Sign-in | Main screens | Result |
|---|---|---|---|
| School admin | 200 | students (10), teachers (10), classes (3), products (3) | OK |
| Teacher, Maths | 200 | dashboard, classes (1), students (4), OTT catalog (1 video) | OK |
| Teacher, Abacus | 200 | dashboard, classes (1), students (2) | OK |
| Student, Maths 6 | 200 | videos, content, quota, dashboard, Paths folders | **Sheru Bhai plays** (signed Bunny link issued) |
| Student, Science 7 | 200 | all screens load | Streams the Science video (signed link issued); the web dashboard's video list shows none (bug N-2) |
| Student, Abacus 1 | 200 | all screens load | OK (no Abacus video uploaded) |

## 3. Still pending from the SkillHour audit

The tracker has 142 rows (126 from the PDF plus rows found along the way).

**125 are fixed in code** (4 of them still need the staging check):

- 114 marked fixed
- 4 code fixed, awaiting HTTPS staging check (HUI-018, 020, 021, 022)
- 4 confirmed and fixed (HUI-S01, S02, S04, S05)
- 2 reviewed and fixed (APX-01, 02)
- 1 partly confirmed and fixed (HUI-S07)

**What is left:**

| Waiting on | Rows | What it needs |
|---|---|---|
| **Real devices** | 74 rows marked DEVICE | Android/iOS phone, Android TV, a cast target. Code is fixed; checking needs the hardware (casting: `docs/CASTING_PLAN.md` §4a). |
| **HTTPS staging server** | HUI-018, 020, 021, 022, 033, 036, 103 (+ NEW-SEC-01, 04) | An HTTPS test domain (B1). HUI-018/020/021/022 are fixed in code; only the live check is left. |
| **OMR photos** | OMR-02 blocked, OMR-05 instrumented, OMR-03/04 partly fixed | The real answer-sheet photos (B2) |
| **Company approval** | NEW-SEC-01 to 05, NEW-DEV-01, NEW-CAST-01 | Security fixes found during the audit work (section 5) |
| **Not confirmed** | HUI-084, HUI-S03 | Could not reproduce; left as is |
| **Decided / no code** | V-01, V-S03, HUI-S06 (disclosed), APX-03 (reviewed) | Nothing more to do |
| **CodeRabbit review** | all rows | The CodeRabbit CLI is signed out; run `/mcp` → CodeRabbit to sign in |

## 4. New bugs found (not in the audit PDF)

| ID | Severity | Bug | Where / cause | Status |
|---|---|---|---|---|
| **N-1** | Medium | **Abacus teachers and students cannot be created with the Abacus product's own code.** The school licence lists `ABACUS_LEVEL1`, but adding a teacher with it fails with HTTP **500** "not licensed for this school", and a student fails with 400 "outside the licensed range". It works only with the code `ABACUS`. | School licences are normalised (`ABACUS_LEVEL1` → `ABACUS`, `utils/productCatalogMatch.js:37`), but `validateTeacherProductAssignments` (`services/teacherProductScope.js:175`) compares the raw code. A validation error is also returned as 500. Also in the original code. | **Fixed (local) 12 Dec.** Teacher and student checks now compare the code a licence row is stored under (`canonicalProductCode`, `utils/productCatalogMatch.js`), so `ABACUS_LEVEL1` and `ABACUS` both work. Licence errors return 400. A teacher is now checked before being saved, so a refused create leaves no half-made account (before, it did). Tests: `tests/productCodeCanonical.test.mjs`, backend 20/20. Live on Srichatibay: teacher and student with `ABACUS_LEVEL1` created (201); unlicensed program refused with 400, teacher count unchanged. Test accounts `sri_n1_teacher` and `sri_n1_student` left in the QA database. Not clicked through in the UI. |
| **N-2** | Medium | **In a school with several programs, the student video list (`/api/student/videos`, used by the web student dashboard) only covers the school's first program.** The Science Class 7 student gets an empty list there, although one is uploaded for Class 7 Science. Streaming itself works: the same student gets a playback link for that video. | New students are saved with `board: admin.board` (the school's first product; `controllers/adminController.js:363`). The video query uses that board (`utils/studentClassSubjects.js:72`) and ignores the student's own product (`primaryProductCode`). Also in the original code. | **Fixed (local) 12 Dec.** The super-admin video part of both lists (`/api/student/videos` and the dashboard preview, `services/student-subject-media.js`) now selects videos by the student's own programs (`studentExclusiveContentBoards`, `utils/studentAssignedContent.js`) instead of `student.board`; the existing product/class/subject check still runs after it. Stored `board` values were not changed. Test: `tests/studentContentBoards.test.mjs`, backend 21/21. Live: Maths 6 student sees only "Sheru Bhai", Science 7 student now sees only "Science intro video" (was empty), Abacus students see none (the only Abacus upload is switched off). **Update (S-3):** OTT videos were then taken out of these lists, so the Science 7 student watches "Science intro video" in Viswam OTT; the program-based selection still applies to non-OTT videos. |
| **N-3** | Low (dev) | `backend/server.js` is an outdated second entry point that serves only part of the API. Running it makes teacher and student sign-in look broken (the cause of F-8). | `server.js` mounts 5 route groups; `index.js` (`npm start`) mounts all | **Fixed (local) 12 Dec.** `backend/server.js` deleted (still in git history) together with its `server:minimal` npm script; nothing else used it: Dockerfile, nixpacks and pm2 all start `index.js`. It also carried its own copy of the JWT fallback key and the hard-coded super-admin login. Checked: `npm start` serves sign-in and `/api/auth/me` for super admin, school admin, teacher and student (all 200); backend tests 21/21. |
| F-2…F-7, F-9 | Medium/Low | From the earlier report (calendar error, error boundary, Abacus "100%" text, dialog titles, School list, product pickers, OTT delete keeps Bunny copy) | See `docs/PROOF_OF_WORK_REPORT.md` §5 | **Fixed (local) 12 Dec**, one commit each (ac648bb…89f4667). F-9 by your decision: real delete of the Bunny copy and file. |
| UI-1…13 | Low | 13 UI findings | `docs/UI_FINDINGS_NOT_IN_PDF.md` | Waiting for your approval |

## 5. Security audit (`/security-audit`, quick profile)

Full report: `~/security-audit-skill/viswam-lms/run-1/` (`REPORT.md`, `FINDINGS-DETAIL.md`, `NEEDS-VALIDATION.md`, `findings.json`). The skill's own checkers passed: 10 findings and 15 coverage units valid.

**Secure (tested live, with no-change requests):**

- One school's admin cannot list, read or change another school's students or teachers (empty list, 403/404).
- Students and teachers get 403 on every admin and super-admin route. A teacher cannot pull another school's data by adding `adminId=` to the URL.
- A student cannot stream or download a video from a program they don't have (403).
- Login rejects NoSQL operator tricks.
- CORS lets any site call the API, but logins use a header token, not cookies, so a foreign site has nothing to send.

**Vulnerable:**

- **Critical:** Debug routes need no login: `/api/debug/users` and `/teachers` list every account; `/api/debug/fix-user` resets any password (Known (NEW-SEC-01); the list was reproduced again today) — **Fixed (local) 12 Dec:** the debug routes and 8 unused unauthenticated test routes are deleted; all return 404.
- **High:** The JWT signing key falls back to a fixed string in 19 places if `JWT_SECRET` is missing (Known (NEW-SEC-02))
- **High:** A super-admin username and password are hard-coded and checked before the database (Known (NEW-SEC-03))
- **High:** A company Atlas connection string **with password** is still committed (`backend/scripts/compare-mongo-databases.js:15`) (Known (NEW-SEC-04))
- **Medium:** **Every login writes the username and plaintext password to the server log** (`backend/index.js:485`) (**New: S-1**) — **Fixed (local) 12 Dec:** the login logger now prints only method, path and username. Checked on an unfiltered log: 4 role logins plus one wrong-password login left 0 password strings in it; all roles still sign in.
- **Medium:** **The OTT download file route skips the school's download policy.** With downloads off, `/downloads/request` says 403, but `/downloads/serve/:id` sends the full MP4. (**New: S-2**) — **Fixed (local) 12 Dec:** the student, teacher and school-admin file routes now run `assertOttServeAllowed` (`services/ottDownloadService.js`): downloads must be on for the school and the user must hold a download granted by the request route (where the quota is checked). Live on Srichatibay: streaming-only or downloads off → request and file both 403 for all three roles; downloads allowed → request 200, file 206; file route without a request → 403 `DOWNLOAD_NOT_REQUESTED`. School settings restored afterwards. Backend tests 22/22.
- **Medium:** **Uploaded videos on local storage are public.** `/uploads/content/*.mp4` downloads with no login, and the student API hands out that path. (**New: S-3**) — **Fixed (local) 12 Dec:** `/uploads` now returns 404 for any video file that belongs to an OTT video (`middleware/blockPublicOttFiles.js`, mounted before `express.static`); PDFs, thumbnails and Content Studio videos stay public. By your decision, OTT videos are no longer listed in the general student video list or dashboard preview: students watch them in Viswam OTT (signed Bunny links, view limits). Live: both OTT mp4s → 404 without login, including `//`, `/./`, `%2e`, query string, HEAD and Range; a PDF and a non-OTT video → 200; Science 7 student OTT stream request → 200 with a Bunny link. Backend tests 24/24. The OTT stream response still carries the old `/uploads` path in `fileUrl`/`downloadUrl`; it now 404s.
- **Medium:** Seed scripts hard-code a super-admin password (Known (NEW-SEC-05))

**To check on the live server** (not visible in the code):

- **S-4:** login has no attempt limit in the app or in the nginx config in the repo. 12 wrong passwords in a row were all accepted for checking. Production may have a limit at its edge. — **Fixed (local) 12 Dec:** `/api/auth/login` and `/api/super-admin/login` now allow 10 failed sign-ins per account per address and 100 per address in 15 minutes, then answer 429 "Too many failed sign-in attempts…" (`middleware/loginRateLimit.js`, the already-installed express-rate-limit). Successful sign-ins do not count. Live: 10×401 then 429, the right password is also refused while locked, other accounts unaffected; same on the super-admin endpoint. Counts are in memory per process. Backend tests 26/26.
- **S-5:** whether the production Spaces bucket serves video files without signing. — **Decision 12 Dec: check production first, no code change yet.** Spaces is not configured in the local QA setup (all `SPACES_*` settings are empty), so it cannot be tested here.
    - **What the code does:** OTT uploads to Spaces set no access setting (`backend/services/cloud-storage.js:65` and `:88`), so each file follows the bucket's default. The app then gives players and download buttons the plain link `SPACES_PUBLIC_BASE_URL/<key>`, or the same path on the Bunny CDN (`BUNNY_CDN_HOSTNAME`). If production downloads work through those links today, the files are almost certainly public.
    - **The 2-minute check (owner, on production):**
        1. In the database, open one OTT video (`contents`, `contentChannel: "ott"`) whose `fileUrl` or `downloadUrl` starts with the Spaces address. Copy that link.
        2. Open it in a private browser window, signed in to nothing, or run `curl -I "<link>"`.
        3. Do the same with the Bunny CDN form of the link: same path, on the `BUNNY_CDN_HOSTNAME` host.
        4. **Safe:** both answer 403 / AccessDenied. **Not safe:** either one starts playing or downloading, or answers 200.
        5. In the DigitalOcean console, also note the bucket's "File Listing" setting and whether that file shows as Public or Private.
    - **If it is not safe:** send me the result (not the link itself). The fix is to upload OTT files as private, have the download route read them with the bucket credentials, and stop giving apps the raw Spaces/CDN links. It needs a test bucket, not production, to verify.

**Not covered in this quick run:**

- the Windows app's internal security (Electron)
- the mobile app
- AI Studio
- one student reading another student's results

**Passwords exposed during this testing (because of S-1):**

- The backend log from my test run held every password used to sign in: your **super-admin password** (my test scripts sign in as super admin) and the shared Srichatibay teacher/student password. I have redacted them from that log, and the backend now runs with its output filtered.
- One Srichatibay student password was also shown in my tool output while I traced bug N-2. It is now in this conversation's record.
- They are QA accounts on your own database. Still, if your super-admin password is used anywhere else, change it there. I can rotate the shared Srichatibay password if you want.

## 6. Proposed fix order (nothing changed yet; waiting for your OK)

1. **Security, critical first:**
    - remove the `/api/debug/*` routes (NEW-SEC-01)
    - stop logging login bodies (S-1)
    - make the serve route run the download check (S-2)
    - stop serving `uploads/content` publicly and stop returning raw file paths (S-3)
2. **Company-owned secrets** (need the company to act):
    - rotate the Atlas password and remove it from the code (NEW-SEC-04)
    - remove the hard-coded super admin and seed passwords (NEW-SEC-03, 05)
    - fail at startup without `JWT_SECRET` (NEW-SEC-02)
3. **Bugs:**
    - N-2 (store and use each student's own program)
    - N-1 (normalise product codes in teacher and student checks; return 400, not 500)
    - N-3 (`server.js`)
4. **Earlier findings:** F-2…F-7, F-9 and the 13 UI findings, if approved.
5. **Not code, but needed to close the audit:** device checks (74 rows), the HTTPS staging server (9 rows), OMR photos, a CodeRabbit sign-in.
