# VISWAM LMS — Master Product Roadmap

Premium EdTech ecosystem (BYJU'S / Khan / Coursera / Duolingo / Notion / Stripe / Linear level).

**Brand:** VISWAM LMS · **Palette:** Navy `#0B1F3A` · Emerald `#00A86B` · Gold `#D4AF37`

---

## Note (May 2026)

**Exam module removed** from student, school admin, and super admin UIs. Class **quizzes** (Assessments) and **IQ Rank Boost** remain. Backend exam APIs may still exist but are unused by the app.

**VISWAM OTT** redesigned (Netflix-style dark UI): `/edu-ott`, `/edu-ott/watch/:id`, `/edu-ott/course/:id`, `/edu-ott/search`, `/edu-ott/my-learning`, `/edu-ott/downloads`.

**OTT product guide (LMS):** see [`VISWAM_OTT_LMS_GUIDE.md`](./VISWAM_OTT_LMS_GUIDE.md) — roles, routes, APIs, and what we did *not* port from standalone Viswam OTT.

**Mobile (Expo Go):** `../mobile/` — same backend, premium native UI for student OTT + role home screens. See `../mobile/README.md`.

---

## Phase 1 — Student Learning Spine (IN PROGRESS)

**Goal:** BYJU'S-style flow: Watch → Quiz → XP → Unlock next chapter.

| # | Task | Status |
|---|------|--------|
| 1.1 | Student dashboard gamification header + bottom nav | Done |
| 1.2 | Edu OTT Netflix rows + premium shell | Done |
| 1.3 | Learning paths roadmap + subject journey cards | Done |
| 1.4 | Backend XP/coins/badges persistence + streak ping | **Active** |
| 1.5 | `ChapterJourney` on subject page (video → quiz gates) | **Active** |
| 1.6 | Fix all quiz CTAs → `/quiz/:id` | **Active** |
| 1.7 | Quiz submit → award XP + mark chapter quiz passed | **Active** |
| 1.8 | Client gamification API + merge server profile | **Active** |

**Key files:** `ChapterJourney.tsx`, `video-chapter-schedule.ts`, `gamificationService.js`, `subject-content.tsx`, `quiz.tsx`

---

## Phase 2 — Subject & Video Experience

| # | Task |
|---|------|
| 2.1 | Premium subject hero + tabs (Journey / Library / Homework) |
| 2.2 | Video watch threshold auto-complete (80% watched) |
| 2.3 | Post-video quiz prompt modal |
| 2.4 | Notes / PDF / homework per chapter panel |
| 2.5 | Student analytics page (weekly hours, quiz trends) |

---

## Phase 3 — Platform Gamification

| # | Task |
|---|------|
| 3.1 | Leaderboards API (school / class / subject / weekly) |
| 3.2 | Coins redemption (future) |
| 3.3 | Notification center (exams, homework, achievements) |
| 3.4 | Certificates (course, Abacus level, competitions) |
| 3.5 | Abacus flagship (levels, timed challenges, certificates) |

---

## Phase 4 — Role Dashboards

| Role | Route | Vision |
|------|--------|--------|
| Student | `/dashboard` | Learning command center |
| Teacher | `/teacher/dashboard` | Class command center |
| School Admin | `/admin/dashboard` | Business dashboard |
| Super Admin | `/super-admin/dashboard` | SaaS analytics (partial) |

---

## Phase 5 — Mobile & Motion

| # | Task |
|---|------|
| 5.1 | Bottom nav on all student routes |
| 5.2 | XP / badge unlock animations |
| 5.3 | Progress ring / bar micro-interactions |
| 5.4 | PWA / install prompts (optional) |

---

## Phase 6 — Enterprise & Content

| # | Task |
|---|------|
| 6.1 | Full VISWAM rebrand of legacy API paths (`asli-prep`) |
| 6.2 | Server-side chapter unlock validation |
| 6.3 | Parent / investor demo mode |
| 6.4 | Revenue & subscription metrics (super admin) |

---

## Architecture

```mermaid
flowchart TB
  subgraph student [Student App]
    Dashboard
    SubjectPage[Subject + ChapterJourney]
    QuizPage[/quiz/:id]
    EduOTT
  end
  subgraph api [Backend /api/student]
    Bootstrap
    Gamification[gamification-profile]
    ChapterProg[video-chapter-progress]
    QuizSubmit[quizzes/:id/submit]
    StreakPing[streak/ping]
  end
  Dashboard --> Bootstrap
  Dashboard --> Gamification
  SubjectPage --> ChapterProg
  QuizPage --> QuizSubmit
  QuizSubmit --> Gamification
  QuizSubmit --> ChapterProg
  Dashboard --> StreakPing
```

---

## Success metrics

- Daily active students (streak growth)
- Chapter completion rate
- Quiz pass rate after video
- Session time / week
- Retention (7-day return)

---

*Last updated: implementation sprint — Phase 1 active.*
