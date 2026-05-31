# How Viswam OTT Works — Vishwam LMS Edition

This document adapts the standalone **Viswam OTT** product guide to **Vishwam LMS** only. Use it for onboarding, QA, and product decisions. It does **not** describe a separate `/login` school app or `/edit-video` studio unless noted as **not in LMS**.

---

## One-line summary

**Super Admin** uploads **OTT videos** tied to **product → class → subject**, assigns **schools** and **OTT plans**; **students** stream only what matches their **class**, **subjects**, and **school license**; **school admins** browse and monitor (not upload). Everything shares one LMS login (`authToken`) and MongoDB `Content` records with `contentChannel: 'ott'`.

---

## Big picture (LMS)

```mermaid
flowchart TB
  subgraph Auth["Single LMS auth"]
    Login["/auth/login or /signin"]
    Token["authToken JWT — all roles"]
  end

  subgraph SuperAdmin["Super Admin"]
    SA["/super-admin/dashboard"]
    OTT["View: Viswam OTT — studio tabs"]
    Schools["View: School Management + /super-admin/schools/:id"]
    Studio["Content studio — Learning Paths YouTube"]
  end

  subgraph SchoolAdmin["School Admin"]
    AD["/admin/dashboard?tab=…"]
    OTTView["tab=eduott — browse + analytics"]
    Classes["Classes, Periods, Timetable, Calendar"]
  end

  subgraph Student["Student"]
    EDU["/edu-ott — Netflix-style home"]
    Watch["/edu-ott/watch/:id"]
    LP["/learning-paths + /subject/:id"]
  end

  subgraph API["Backend"]
    CH["/api/super-admin/curriculum/channel-content"]
    REST["/api/super-admin/ott/schools/:id/restrictions"]
    STU["/api/student/asli-prep-content?channel=ott"]
    PROG["/api/student/ott/progress, watchlist, …"]
  end

  Login --> Token
  Token --> SA
  Token --> AD
  Token --> EDU
  SA --> CH
  SA --> REST
  AD --> CH
  EDU --> STU
  EDU --> PROG
```

**Typical deploy:** Vercel (client) + Railway (API) + MongoDB Atlas + `/uploads/` for video files.

---

## Standalone OTT guide → LMS mapping

| Standalone concept | In Vishwam LMS |
|------------------|----------------|
| `/super-admin` + 8 sidebar tabs | `/super-admin/dashboard` + **top nav views** (Dashboard, Products, School Management, Content studio, **Viswam OTT**, Calendar, Analytics, Subscriptions, Settings) |
| `/login` school + `schoolToken` | **`/signin`** + **`authToken`** (role `admin` / `student` / `teacher` / `super-admin`) |
| Class → Subject → Video | **Product** → **Class number** → **Subject** → **`Content`** (`type: Video`, `contentChannel: 'ott'`) |
| Videos tab upload | **Viswam OTT** view → Upload tab → `POST /api/super-admin/curriculum/channel-content` |
| School Restrictions tab | **Viswam OTT** → School access tab → `PUT /api/super-admin/ott/schools/:schoolId/restrictions` |
| Learning Library tree | Student **`/edu-ott`** rows + **`/edu-ott/course/:subjectId`**; admin **`?tab=eduott`** |
| `/edit-video` Viswam Studio | **Not in LMS** — trim/chapters/export studio is out of scope; use upload + title/metadata only |
| Dump / restore videos | **Not in LMS** — delete sets `isActive: false` (soft delete); no dump bucket |
| Global search (server) | Student **`/edu-ott/search`** filters **loaded catalog client-side** |
| Download requests workflow | **`/edu-ott/downloads`** UI shell; server approval queue **not wired**; `features.downloads` on plan |
| Device limits at login | **Plan field only** (`maxDevicesPerUser`) — **not enforced** yet |
| Reports tab (school) | LMS **Analytics** on admin OTT tab + student progress APIs |

---

## Roles — who sees what

| | **Super Admin** | **School Admin** | **Student** |
|---|-----------------|------------------|-------------|
| **Login** | `/auth/login` (super-admin role) | `/signin` | `/signin` |
| **OTT UI** | Viswam OTT studio (upload, catalog, school restrictions) | Dashboard → **Viswam OTT** tab (view + analytics) | **`/edu-ott`** streaming app |
| **Creates OTT videos** | Yes | No | No |
| **Creates schools** | Yes (School Management) | No | No |
| **Sets OTT plan / suspend** | Yes | No | No |
| **Sees videos** | Full platform catalog | Licensed **products** only | **Same class** + assigned **subjects** + school rules |

**Teachers** use `/teacher/dashboard` for class teaching; OTT consumption is primarily **student-facing** (`/edu-ott`).

---

## Content model (LMS hierarchy)

```
Product (productCode — e.g. asli_prep, abacus)
  └── Platform curriculum: CatalogClass / subjects per product
School Class (section, assignedSubjects, productCode)
  └── Subject (classNumber, productCode, linked to class)
        └── Content
              ├── contentChannel: 'learning_path'  → YouTube only
              └── contentChannel: 'ott'            → uploaded file (/uploads/…)
```

**Rules enforced today:**

| Rule | Where |
|------|--------|
| OTT must be **uploaded file**, not YouTube | `createChannelContentHandler` |
| **Class number required** on OTT upload | Same |
| **Subject** must be valid ObjectId | Same |
| Student sees OTT only if **same class** as video | `studentCanAccessOttContent` |
| Student needs subject in **class library** | `buildStudentOttContext` |
| Student needs **licensed product** on school/admin | `allowedProductCodes` |
| School **suspended** → empty OTT catalog | `student.js` + `studentOttAccess` |
| School **contentAccess** allowlists | `matchesSchoolContentAccess` |

**UI upload order (Super Admin):** Product → Subject (filtered by product/class) → file → title → publish.

---

## Routes (actual LMS paths)

### Public / auth

| Route | Purpose |
|-------|---------|
| `/`, `/signin`, `/auth/login` | Login (all roles) |
| `/auth/register` | Registration (if enabled) |

### Super Admin

| Route | Purpose |
|-------|---------|
| `/super-admin/dashboard` | Main shell; switch view via top nav (not separate URLs per tab) |
| `/super-admin/schools/:id` | Manage one school: classes, students, teachers, **periods** |
| Viswam OTT (in-dashboard) | Upload · School access · Catalog |

### School Admin

| Route | Purpose |
|-------|---------|
| `/admin/dashboard` | Home, classes, periods, learning paths, **Viswam OTT**, timetable, calendar |
| `/admin/dashboard?tab=eduott` | OTT browse / analytics |
| `/admin/subject/:id` | Subject content management |

### Student OTT

| Route | Purpose |
|-------|---------|
| `/edu-ott` | Home — hero, rows, continue watching |
| `/edu-ott/watch/:id` | Player |
| `/edu-ott/course/:id` | Subject / course detail |
| `/edu-ott/search` | Search within loaded catalog |
| `/edu-ott/my-learning` | Progress |
| `/edu-ott/downloads` | Downloads UI (plan-gated when wired) |

### Also related (not OTT channel)

| Route | Purpose |
|-------|---------|
| `/learning-paths`, `/subject/:id` | YouTube learning path + subject journey |
| `/dashboard` | Student main dashboard (includes OTT entry) |

---

## Super Admin — Viswam OTT studio (3 tabs)

Path: **`/super-admin/dashboard`** → **Viswam OTT** (premium cinema layout).

### Upload
- Pick **product, subject, class** (`ProductSubjectPicker`).
- Upload file to server → `fileUrl` under `/uploads/`.
- Set title, max quality (480p / 720p / 1080p).
- **Add to OTT catalog** → `POST /api/super-admin/curriculum/channel-content` with `contentChannel: 'ott'`.

### School access
- Select school → plan (basic / standard / premium / enterprise).
- Status: active / throttled / **suspended**.
- Toggles: downloads, HD streaming.
- **Save** → `PUT /api/super-admin/ott/schools/:schoolId/restrictions`.

### Catalog
- Grid or list of all OTT `Content`.
- Filter by class / product.
- Preview player, delete (soft `isActive: false`).

**Strict visibility notice** (shown in UI): students only see videos for their class + licensed product + server restrictions.

---

## School Admin — OTT usage

After login → **`/admin/dashboard`** → **Viswam OTT** tab.

- Lists OTT videos for **products assigned to that school** (`GET /api/admin/curriculum/channel-content?channel=ott`).
- Analytics: `GET /api/admin/ott/analytics`.
- Does **not** upload videos or change school restrictions (Super Admin only).
- **Periods** tab: read-only view of period slots and assigned materials.

---

## Student — streaming experience

1. Login → **`/dashboard`** or open **`/edu-ott`** from nav.
2. Catalog from `GET /api/student/asli-prep-content?type=Video&channel=ott` (filtered server-side).
3. Play → **`/edu-ott/watch/:id`**; progress → `/api/student/ott/progress`, watchlist APIs.
4. If school is **suspended**, API returns empty list + message.

**Not duplicated from standalone app:** chapters editor, quiz checkpoints in player, server FFmpeg render, Electron offline (unless you add later).

---

## Backend API (OTT-focused)

| Area | Endpoints |
|------|-----------|
| **Catalog (super admin)** | `GET/POST /api/super-admin/curriculum/channel-content`, `DELETE …/:id` |
| **Schools + restrictions** | `GET /api/super-admin/ott/schools`, `GET/PUT …/schools/:schoolId/restrictions` |
| **Catalog (school admin)** | `GET /api/admin/curriculum/channel-content?channel=ott` |
| **Student catalog** | `GET /api/student/asli-prep-content?channel=ott` |
| **Student engagement** | `/api/student/ott/progress`, `continue-watching`, `watchlist`, `analytics` |

Auth: `Authorization: Bearer <authToken>`.

**Key files:**
- `backend/controllers/curriculumHubController.js`
- `backend/utils/studentOttAccess.js`
- `backend/services/ottRestrictionService.js`
- `backend/constants/ottPlans.js`
- `client/src/components/super-admin/super-admin-ott-studio.tsx`
- `client/src/components/viswam-ott/*`

---

## Restriction system (multi-school)

Plans: **basic**, **standard**, **premium**, **enterprise** (`ottPlans.js` presets).

| Control | Super Admin UI | Student impact |
|---------|----------------|----------------|
| **Suspended** | School access tab | No OTT videos returned |
| **Throttled** | Status | Logic exists; quality cap 480p when wired on stream |
| **Downloads off** | Feature toggle | Should block download APIs when wired |
| **contentAccess** allowlists | Stored on `School.ottRestrictions` | Filters by class / subject / video IDs |
| **maxDevicesPerUser** | Plan preset | **Not enforced** yet |

Merged per school: `mergeOttRestrictions(school)` in `ottRestrictionService.js`.

---

## End-to-end journeys (LMS)

### A. Platform setup (Super Admin)
1. **Products** → define product lines and levels.
2. **Content studio** → curriculum classes/subjects (or sync from product).
3. **Viswam OTT** → Upload → Class 10 → Mathematics → video file.
4. **School Management** → create school (code, products, classes).
5. **Viswam OTT → School access** → Standard plan, Active.
6. School admin signs in → **Viswam OTT** tab sees video (product licensed).
7. Student in Class 10 with subject assigned → **`/edu-ott`** sees video.

### B. Student watches
1. `/signin` → `/edu-ott`.
2. Open row / course → play.
3. Progress saved via `/api/student/ott/progress`.

### C. Restrict a school
1. Super Admin → Viswam OTT → School access → **Suspended**.
2. Students at that school get empty OTT catalog; admins may get blocked on OTT API (see below).

---

## What we intentionally did **not** port from standalone OTT

- Separate marketing home and `/super-admin/login` only URLs (LMS uses unified auth).
- **`schoolToken`** — use **`authToken`** only.
- **Viswam Studio** (`/edit-video`) — FFmpeg timeline, chapters, server render.
- **Dump** storage tier and restore workflow.
- **Server global search** across all entities.
- **Download request approval** queue and monthly quotas (UI placeholder only).
- **Device registration** at login.

These can be phased in later if product requires them.

---

## Suggested QA checklist (LMS)

1. Super Admin upload OTT for Class X + Subject S → appears in catalog.
2. Student Class X + subject S → video visible on `/edu-ott`.
3. Student Class Y → same video **hidden**.
4. Remove product from school → admin/student lose access.
5. Suspend school → student OTT empty; admin OTT list blocked or empty.
6. Delete from catalog → student cannot play old ID.
7. Learning path YouTube video → appears under Learning Paths, **not** OTT upload.

---

## Related docs

- `docs/VISWAM_ROADMAP.md` — product phases and student `/edu-ott` routes.
- Premium UI: `client/src/styles/premium-shell.css`, `viswam-ott.css`, Super Admin top nav.

---

*Last updated for Vishwam LMS monorepo (client + backend). For standalone OTT deployment docs, use your original guide only where this file says “not in LMS”.*
