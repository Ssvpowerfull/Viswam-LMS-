# SkillHour — Demo Guide for the QA Audit Fixes

**Code:** `C:\Users\LENOVO\Desktop\Viswam-LMS--Main\Viswam-LMS--main-QA-fixed` (branch `v2-testing`, every fix is a separate commit — `git log --oneline` lists them)
**Database:** your own QA database (MongoDB Atlas cluster `viswam-qa`), never the company's. **Date:** 12 December 2026

## 1. Start the app (Windows PowerShell)

Run each block in its own PowerShell window. The first run needs `npm ci` (downloads the libraries, a few minutes); later runs only need the last line.

**Backend (API, port 5000):**

```
cd C:\Users\LENOVO\Desktop\Viswam-LMS--Main\Viswam-LMS--main-QA-fixed\backend
npm ci
npm start
```

Wait for `Connection State: Connected`. If it says it cannot reach MongoDB, your internet address changed: add the new one in MongoDB Atlas → Network Access.

**Web app (port 5173):**

```
cd C:\Users\LENOVO\Desktop\Viswam-LMS--Main\Viswam-LMS--main-QA-fixed\client
npm ci
npm run dev
```

Then open:

| Screen | Address |
|---|---|
| Web app (all roles) | http://localhost:5173/login |
| Smart TV app (in the browser, best at full screen) | http://localhost:5173/tv/login |
| Registration page | http://localhost:5173/auth/register |

Only run one copy at a time: if the WSL copy is also running on ports 5000/5173, stop it first. To stop either window, press `Ctrl + C`.

## 2. Logins

Passwords are **not** written in this guide. They are in the logins file on the Linux side; show them with:

```
wsl cat ~/viswam-lms/qa-logins.env
```

| Role | Username | Password variable |
|---|---|---|
| Super admin (platform owner) | in `QA_SUPERADMIN_ID` | `QA_SUPERADMIN_PASSWORD` |
| School admin — Viswam QA School | `viswam` | `QA_SCHOOL_PASSWORD` |
| Teacher — Viswam QA School | `prasanna` | `QA_TEACHER_PASSWORD` |
| School admin — Srichatibay | `srichatibay` | `QA_SRI_ADMIN_PASSWORD` |
| Teachers — Srichatibay | `sri_teacher1` … `sri_teacher10` | `QA_SRI_PEOPLE_PASSWORD` |
| Students — Srichatibay | `sri_student1` … `sri_student10` | `QA_SRI_PEOPLE_PASSWORD` |

Srichatibay has Maths G6, Science G7 and Abacus L1, and two OTT videos ("Sheru Bhai", "Science intro video").

## 3. How the application works (the whole flow)

SkillHour is one product on six surfaces: web, Smart TV, Windows desktop, Android/iOS mobile, plus the API and the OMR scanner behind them. There are four roles, each set up by the one above it.

```
Super admin ──creates──> Products (books/courses) and their curriculum
     │                   Schools (each with a school admin) + which products and how many seats
     │                   Teachers, content (videos, PDFs, learning paths), OTT videos, exams, OMR papers
     ▼
School admin ──manages──> Teachers and students (one by one or CSV import), classes,
     │                    learning periods and timetable, calendar, OTT usage
     ▼
Teacher ──runs──> Periods, learning paths, exams/quizzes, OMR sheet scanning (phone), Abacus practice
     ▼
Student ──uses──> Dashboard and study calendar, learning paths (textbooks, videos, chapters),
                  quizzes and exams, Viswam OTT videos (web, TV, phone, casting to a TV), Abacus practice
```

**A typical demo walk-through (about 15 minutes):**

1. **Super admin** → Dashboard (totals, server storage) → Products → School Management (Srichatibay, its products and seats) → Content studio → Viswam OTT (the two videos, stream/download settings) → Exams / OMR.
2. **School admin** (`srichatibay`) → Teachers, Students → Learning periods (product names now show) → Calendar.
3. **Teacher** (`sri_teacher10`) → Overview → Periods → Learning paths.
4. **Student** (`sri_student1`) → Dashboard and study calendar → Learning paths (Abacus roadmap, subject cards) → OTT video.
5. **TV** (`/tv/login`, same student) → Home → Browse OTT → play a video with the arrow keys and Enter.

## 4. What the audit found, and how to show each fix

The audit report listed **132 issues** in 9 groups. We also found and fixed others outside the report (section 5). Full detail per issue: `docs\QA_FIX_TRACKER.md`; status and security: `docs\SkillHour_Status_and_Security_2026-12-12.pdf`.

| Group | Issues | What was wrong | How to show the fix |
|---|---|---|---|
| Security & sign-in | 7 | Anyone could register as a school admin; staff pages opened for the wrong role; production apps used a plain-HTTP server address | On `/auth/register` only a student account can be made. Sign in as a student and type `/super-admin` in the address bar: you are sent away. |
| Hard-coded data + OTT quota | 12 | Screens showed made-up names, numbers and sample rows when real data was missing | Every number on the dashboards comes from the database; nothing invented when it is empty. |
| Casting | 6 | Cast button blocked on iPhone; offline video stopped when leaving the player; no error or Retry on the TV | Needs the phone app and a Cast TV (in progress, see section 6). |
| Volume / audio | 4 | Volume and audio-focus behaviour undefined | Phone/TV check (section 6). |
| TV remote navigation | 5 | Some TV screens could not be reached or used with the arrow keys | On `/tv/home`, move only with the arrow keys and Enter. |
| OMR scanning | 5 | Wrong roll-number matches, confidence capped at 0.78, no timing data | Roll numbers with leading zeros now match; graded confidence. Same-sheet tests need photos from the company. |
| **Error handling (biggest group)** | 63 | When a request failed, screens showed "No data", "0" or "0%" as if true — users could not tell a failure from an empty school | **Best live demo:** open any screen, stop the backend (`Ctrl + C`), then refresh or move to another screen: you now see "Couldn't load …" with a **Retry** button. Start the backend again and press Retry. |
| Misleading UI + calculations | 20 | Wrong percentages, fake progress, labels that promised things the app does not do | Progress rings appear only when there is real progress; buttons that did nothing were removed. |
| Suspected + appendix | 10 | Items the audit was unsure about | Each was checked: fixed where real; 3 closed as not real (written up in the tracker). |

## 5. Fixed beyond the audit report

| ID | What it was | How to show it |
|---|---|---|
| S-3 | OTT videos could be downloaded directly from the server's `/uploads` folder, bypassing OTT access rules | Open a video file's `/uploads/...` address directly: 404. Normal playback still works. |
| S-4 | Unlimited password guessing | Enter a wrong password 10 times: sign-in is locked for 15 minutes (other accounts still work). Use a teacher account, not your super-admin. |
| NEW-SEC-01 | 22 unprotected test/debug server routes | Removed; they now return 404. |
| F-9 | Deleting an OTT video only hid it; the files stayed on the server and on Bunny | Viswam OTT → bin icon → confirm: the file and the Bunny copy are really deleted. **Only use a throwaway test video.** |
| Products list | School admins and teachers could not read product names (blocked request) | Srichatibay admin → Learning periods: product names show. |
| UI-01 … UI-15 | Unreadable dark headings and logo, a "Live" badge on failed reads, TV screens without Retry, small/faint text, toasts covering the phone header | Learning paths, TV header and sidebar now readable; super-admin "Server storage" shows Retry when the reading fails. Before/after pictures: `docs\SkillHour_UI_Findings_Not_In_Audit_2026-12-12.pdf`. |
| N-1 … N-3 | Abacus teachers and students could not be added with the Abacus product's own code; in a school with several programs the student video list covered only the first program; an outdated second server file made sign-in look broken | Add an Abacus teacher in Srichatibay; a Science G7 student sees Science videos. S-1, S-2 and the rest: status report. |

## 6. Still open (needs the company or real hardware)

See `docs\SkillHour_Open_Items_2026-12-12.pdf`. In short: 6 items await company approval, 4 need the real HTTPS domain, 4 OMR items need photos of one sheet, and 32 fixed items need a check on a real phone, TV or staging server. The phone app with the casting fixes is being built (first build of the Android tools on this PC was interrupted; it needs to be restarted).

## 7. Tips for the demo

- Use the Srichatibay accounts: they have the most data.
- For the error-handling demo, stopping the backend is the quickest way to make every request fail at once.
- Don't run the lockout demo (S-4) on the super-admin account: it locks you out for 15 minutes.
- Don't delete "Sheru Bhai" or "Science intro video".
