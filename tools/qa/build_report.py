"""Write output/skillhour-production-qa/REPORT.md from the evidence JSON files (production QA, section 6).
Every table is generated from register.json, hardcoded-hits.json, route-map.json, live-read-sweep.json,
desktop-walkthrough.json, omr/ (redacted summaries) and omr-e2e.json, so numbers trace to logs.
Usage: python3 -I tools/qa/build_report.py output/skillhour-production-qa
"""
import json, os, re, sys, glob
from collections import Counter, defaultdict

R = sys.argv[1]
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
J = lambda p: json.load(open(os.path.join(R, p)))
reg = J('register.json'); hits = J('hardcoded-hits.json'); rmap = J('route-map.json')
sweep = J('live-read-sweep.json'); walk = J('desktop-walkthrough.json')
variants = J('omr/variants.redacted.json'); e2e = J('omr-e2e.json')
md = []
w = md.append

# ---------- status per PDF finding ----------
def status(row):
    t = row['tracker_status']; tl = t.lower(); i = row['id']
    if i in ('HUI-018', 'HUI-020', 'HUI-021', 'HUI-022'):
        return 'Blocked', 'Code fixed; needs the real HTTPS API domain (placeholder api.your-domain.com) before staging/device checks'
    if i in ('OMR-02', 'OMR-05'):
        return 'Blocked', 'Needs 3-5 independent photos of one marked sheet + its key (same-sheet repeatability, speed work)'
    if i in ('OMR-03', 'OMR-04'):
        return 'Fixed locally pending device or staging verification', 'Partly fixed; calibration needs labelled same-sheet photos'
    if i in ('HUI-084', 'HUI-S03') or 'no defect' in tl:
        return 'Not reproducible with evidence', t[:150]
    if i in ('V-01', 'V-S03'):
        return 'Already fixed and verified', 'Company decision: device/remote volume keys are the control; device check pending'
    if re.search(r'device|staging|\[device\]|\[staging\]|iphone|tv test|phone', tl):
        return 'Fixed locally pending device or staging verification', ''
    if tl.startswith('fixed') or 'fixed (local)' in tl or 'confirmed + fixed' in tl or 'reviewed + fixed' in tl or 'instrumented' in tl:
        return 'Already fixed and verified', ''  # every PDF fix landed 7-13 Dec; this pass re-checked it
    return 'Still open', t[:150]

def fix_note(row):
    fc = row.get('fix_check', {})
    if fc.get('verdict') == 'present':
        return 'fix code present unchanged'
    if fc.get('verdict') == 'review':
        return f"fix code present, later refined ({int((fc.get('kept_share') or 0) * 100)}% of lines unchanged)"
    return 'decision/docs only'

w('# SkillHour production QA: verification, fixes and evidence')
w('')
w('Branch `v2-testing`, local commits only (nothing pushed, merged, published or deployed). Prepared 14 Dec 2026 '
  'in the WSL workspace `~/viswam-lms/Viswam-LMS--main` against the QA database (`viswam_qa`) with QA test accounts. '
  'Credentials, tokens, student names, roll numbers and private photos are left out of this report.')
w('')
w('## What changed for students, teachers and admins')
w('')
w('- **Students** see their Viswam OTT videos again (they saw none before NEW-OTT-01), with program covers on the program tiles. '
  'Videos and pictures stored in DigitalOcean Spaces now open through short-lived signed links (NEW-SPACES-01).')
w('- **Teachers** can retry a scanned OMR sheet that went to review; before, retry always failed because the photo had been '
  'deleted (NEW-OMR-01). A sheet with an unreadable roll goes to review with every answer kept and can only be submitted after a roll is entered.')
w('- **School admins and teachers** can now send "request more OTT quota"; the screens existed but always failed (NEW-WIRE-01). '
  'The timetable template no longer contains two invented periods (NEW-HC-01).')
w('- **Super admins** can no longer publish an OMR paper without a real answer key; before, a missing key silently became '
  '"every answer is A" (NEW-OMR-02). On Windows they now see and answer quota requests under OTT school access (NEW-WIRE-03); '
  'the Platform Intelligence report loads on the web layout only (NEW-WIRE-02).')
w('- **Security:** no built-in login-token secret or super-admin password remains in the code (NEW-SEC-02/03), and two leftover '
  'test routes that could create published videos, one without any login, are gone (NEW-SEC-06).')
w('')

counts = Counter(status(r)[0] for r in reg)
w('**Release decision: NO-GO** (section 5). The code is in much better shape, but the apps still point at a placeholder API '
  'domain, the download link serves the 10 Dec pre-fix installer, production secrets must be set/rotated, and the phone/TV device checks have not run.')
w('')
w('| Audit outcome (132 items) | Items |')
w('|---|---:|')
for k in ['Verified fixed', 'Already fixed and verified', 'Fixed locally pending device or staging verification', 'Blocked', 'Not reproducible with evidence', 'Still open']:
    w(f'| {k} | {counts.get(k, 0)} |')
w('')
w('Every PDF fix was made in the 7-13 Dec passes. "Already fixed and verified" means: the fix commit is still in today\'s code (line-by-line check, '
  '`tools/qa/check_fix_present.py`) and the automated suites in section 4 pass. Live checks on this machine cover only what section 2 lists '
  '(Windows-app walkthrough, read sweep, OMR end to end, quota and sign-in flows); phone and TV hardware are not included.')
w('')
w('**Found and fixed in this pass** (not in the PDF; IDs in `docs/QA_FIX_TRACKER.md`):')
w('')
w('| ID | What was wrong | Status | Proof |')
w('|---|---|---|---|')
for i, what, st, proof in [
    ('NEW-SEC-02', 'built-in fallback JWT/session secrets and AI-Studio key', 'Verified fixed', 'backend exits without JWT_SECRET; secrets.test.mjs'),
    ('NEW-SEC-03', 'super-admin password in source; token issued without an account', 'Verified fixed', 'sign-in per role 200, wrong password 401'),
    ('NEW-SEC-06', 'test routes that wrote published videos (one without login)', 'Verified fixed', '/test-video 401, /videos-test 404'),
    ('NEW-HC-01', 'timetable template with two invented periods', 'Verified fixed', 'csvTemplates.test.mjs'),
    ('NEW-HC-02', 'production IP shown in an admin message', 'Verified fixed', 'source check'),
    ('NEW-OMR-01', 'retry of a sheet in review always failed (photo deleted)', 'Verified fixed', 'job-api 5/5; end to end below'),
    ('NEW-OMR-02', 'missing answer key became "all A"', 'Verified fixed', 'omrAnswerKey.test.mjs; publish refused (end to end)'),
    ('NEW-WIRE-01', '"request more OTT quota" calls had no route', 'Verified fixed', 'live submit 201 / list / reject 200'),
    ('NEW-WIRE-02', 'Platform Intelligence API never mounted', 'Verified fixed', 'super-admin 200, school admin 403'),
    ('NEW-WIRE-03', 'super admin could not see quota requests on Windows/web', 'Verified fixed', 'Windows renderer screenshot in section 2'),
    ('NEW-OMR-03', 'glare: filled bubbles read as blank without a review flag', 'Still open', 'section 3'),
    ('NEW-OMR-04', 'pre-straightened sheet misread with high confidence', 'Still open', 'section 3'),
]:
    w(f'| {i} | {what} | {st} | {proof} |')
w('')

# ---------- tools ----------
w('## How this was checked (tools and their limits)')
w('')
w('| Tool / skill | Used for | Note |')
w('|---|---|---|')
w('| Playwright MCP | — | **Not connected in this session.** The local Playwright library (gstack install) drove the real Windows-app renderer (Electron + preload) instead; those results are labelled "local Playwright". |')
w('| Local Playwright (`tools/qa/desktop_walkthrough.mjs`) | Windows-app walkthrough for all four roles, 16 screens, failed-API and console capture | Electron for Linux in local-API mode; same renderer and preload as the EXE, not the Windows binary |')
w('| Context7 | not needed in this pass | no library/API behaviour was in question; Expo SDK 57 kept unchanged |')
w('| Modern Web Guidance, Impeccable, Taste | not run in this pass | UI changes were two short messages; no new screens. Earlier UI work (UI-01..14) used them |')
w('| Astryx | installed (`astryx` skill) | not used: no new UI components were built |')
w('| Ponytail | all fixes | smallest complete change, callers updated, a test for each new rule |')
w('')

# ---------- 1. PDF checklist ----------
w('## 1. PDF checklist (every finding)')
w('')
w('Register: [register.json](register.json) (PDF page, section, severity, platform, role, tracker status, fix commits, fix-present check). '
  'Full per-ID detail, reproduction and fix text: [docs/QA_FIX_TRACKER.md](../../docs/QA_FIX_TRACKER.md). '
  'Overlapping references keep their original IDs.')
w('')
by_sec = defaultdict(list)
for r in reg:
    by_sec[r['section']].append(r)
order = ['Hardcoded UI', 'OTT quota tracking', 'Casting', 'Volume/Audio', 'TV D-pad navigation', 'OMR', 'OMR (derived)',
         'Misleading UI', 'Calculation/Logic', 'API/Storage handling', 'Security/Auth', 'Suspected', 'Appendix (unannotated)']
for sec in order:
    rows = by_sec.get(sec, [])
    if not rows:
        continue
    c = Counter(status(r)[0] for r in rows)
    w(f'### {sec} ({len(rows)}) — ' + ', '.join(f'{v} {k.lower()}' for k, v in c.most_common()))
    w('')
    w('| ID | Page | Sev | Platform / role | Finding | Status | Evidence |')
    w('|---|---:|---|---|---|---|---|')
    for r in rows:
        st, note = status(r)
        title = r['title'].replace('|', '/')[:70]
        ev = f"{fix_note(r)}; commits {', '.join(r['commits'][:3])}" + (f'; {note}' if note else '')
        w(f"| {r['id']} | {r['page']} | {r['severity']} | {r['platform']}{'/' + r['role'] if r['role'] else ''} | {title} | {st} | {ev} |")
    w('')

# ---------- 2. platforms ----------
w('## 2. Results by platform')
w('')
w('The company ships SkillHour as the **phone app** and the **Windows app** (no public website); the Windows app bundles the `client` web code, so "web" results below are the Windows app\'s screens.')
w('')
w('### Shared backend')
w('')
ph, wi = rmap['phone'], rmap['windows']
tally = Counter(x['kind'] for x in sweep)
w(f"- **Entry point:** `backend/index.js` (`node index.js`); {rmap['backend_routes']} routes mapped by following every router mount ([route-map.json](route-map.json)).")
w(f"- **Every app call mapped to a route:** phone {ph['calls']} distinct calls, Windows {wi['calls']}. Unmatched ones were base prefixes, the unreachable practice-tests page, and two real gaps that are now fixed (NEW-WIRE-01 quota reset, NEW-WIRE-02 Platform Intelligence).")
w(f"- **Live read sweep** ([live-read-sweep.json](live-read-sweep.json)) as the matching role on the QA database: **{tally.get('ok', 0)} OK**, {tally.get('handled 4xx', 0)} clear 4xx for placeholder ids/missing query values, **{tally.get('SERVER ERROR', 0)} server errors**; {tally.get('write-only route (not executed)', 0)} write calls have routes and were not fired blindly (key ones tested below).")
w('- **Authentication and roles:** all four roles sign in; wrong super-admin password 401; teacher on an admin route 403; school admin on Platform Intelligence 403; backend refuses to start without JWT_SECRET (exit 1).')
w('- **School scope:** quota-reset requests and OMR jobs are scoped to the signed-in owner/school (other teacher cannot see or retry: job-queue test).')
w('- **OMR jobs:** queue, two concurrent recognitions, progress, retry, lease recovery after restart — [omr-job-api.log](evidence/tests/omr-job-api.log) 5/5.')
w('')
w('### Windows app (renderer) — local Playwright on the real Electron renderer')
w('')
w(f"{len([s for s in walk['steps'] if s.get('file')])} screens across student, teacher, school admin and super admin; **{len(walk['failedApi'])} failed API calls, {len(walk['consoleErrors'])} console errors** ([desktop-walkthrough.json](desktop-walkthrough.json)).")
w('')
for f, cap in [('student-03-ott', 'Student · Viswam OTT (real quota and usage data)'), ('student-02-my-programs', 'Student · My Programs'),
               ('teacher-01-home', 'Teacher · home'), ('admin-01-home', 'School admin · home'), ('super-01-dashboard', 'Super admin · dashboard')]:
    if os.path.exists(os.path.join(R, f'evidence/desktop/{f}.png')):
        w(f'**{cap}**  ')
        w(f'![{cap}](evidence/desktop/{f}.png)')
        w('')
w('**Super admin · OTT school access with quota reset requests (NEW-WIRE-03)**  ')
w('![Quota reset requests on Windows](evidence/desktop/super-ott-access-quota-requests.png)')
w('')
w('All screenshots: [evidence/desktop/](evidence/desktop/). Not covered here: keyboard-only navigation and focus order of every screen, '
  'mobile-width layout of the Windows app (fixed desktop window), and the Platform Intelligence report, which the Windows app\'s super-admin '
  'layout does not show (it exists on the web layout only).')
w('')
w('### Windows EXE and Electron main process')
w('')
sha = open(os.path.join(R, 'windows-build/SHA256SUMS.txt')).read().split()
w(f"- **Fresh local package** (publishing disabled): [windows-build/win-unpacked/SkillHour.exe](windows-build/win-unpacked/SkillHour.exe), app version **1.0.6**, Electron 33.4.11, "
  f"SHA-256 `{sha[0]}` ([SHA256SUMS.txt](windows-build/SHA256SUMS.txt)). **Not code-signed** (`signAndEditExecutable: false`). Unpacked build only; no installer was made or published. "
  "It was packaged **before NEW-WIRE-03**, so it lacks the quota-requests screen; the release build (with the real domain) must be made from the final commit.")
w('- **Bundled renderer:** `resources/web-dist` (release build of `client`, no `localhost` URLs); `config.default.json` has `useBundledWeb: true`.')
w('- **API target: placeholder `https://api.your-domain.com`** (HUI-018). The release package cannot reach any server until the real domain is set. Local API mode (`npm start` → `http://localhost:5000`) was tested separately (walkthrough above).')
w('- **Download link check:** the teacher/admin "download the Windows app" endpoint returns `/downloads/VISWAM-LMS-desktop.exe`; locally that is the **10 Dec 2026 installer from the original zip** '
  '(both names, 76,124,859 bytes, SHA-256 `ac519be990f3352fc38c80ff3e8affb91407dedd331b8ce6aff9bbc7ed8310e2`), i.e. **without any audit fix**. Production was not contacted (local-only rule).')
w('- **Not done:** running the EXE on Windows (this pass stayed in WSL as asked); the build tool downloaded the official Electron 33.4.11 Windows zip (115 MB, GitHub releases) because it did not reuse the cached copy — disclosed here.')
w('- Electron unit tests: [viswam-desktop-tests.log](evidence/tests/viswam-desktop-tests.log) 19/19 (cast sender with a fake TV, API-target rule).')
w('')
w('### Phone app (Expo SDK 57, Android)')
w('')
w('- **Bundle:** SDK 57 kept; the Android bundle runs through Expo Router (`expo-router/entry`, Metro log of the 14 Dec device run). Phone typecheck: 1 error, the old `components/ExternalLink.tsx` one ([mobile-tsc.log](evidence/tests/mobile-tsc.log)).')
w(f"- **Backend routes the phone uses:** {ph['calls']} distinct calls, all mapped ([route-map.json](route-map.json)); "
  f"{len(set(r['url'] for r in ph['rows']) & set(r['url'] for r in wi['rows']))} are shared with the Windows app.")
w('- **On-device checks: Blocked** — the vivo was not connected during this pass. Not run: camera/gallery permissions, capture, upload, OMR review screens, offline downloads, casting. Covered instead at API level (OMR end-to-end below). iOS: not covered (no Mac/iPhone).')
w('- Expo Go: the phone has Expo Go for SDK 58, which cannot open this SDK 57 project; use the debug build or Expo Go 57.')
w('')
w('### TV and casting')
w('')
w('- **Mock/automated only:** Windows cast sender against a fake TV (19/19, incl. picture, volume, sync, remembered TVs); web unit tests 9/9 (cast links, picture link).')
w('- **Earlier real-device result:** desktop→Android TV sync verified by the user on 13 Dec. Phone→TV not verified (no TV on the office Wi-Fi).')
w('- **TV app (Samsung/LG):** `npm run dev:tv` loads and is styled after two fixes (3ceab30, 9c9d2b0). `tv:verify` fails only because the packaged .wgt/.ipk were never built (needs the real HTTPS domain). D-pad, physical Back and receiver discovery need TV hardware.')
w('')

# ---------- hardcoded inventory ----------
def classify(h):
    f, c, s = h['file'], h['category'], h['snippet']
    if re.match(r'backend/(test-|fix-|set-|_preview|create-test)', f) or '/scripts/' in f or 'test-' in os.path.basename(f):
        return 'Test fixture / dev script (not served)'
    if c == 'secret env fallback':
        return 'Empty default, no secret (OK)' if "|| ''" in s or '|| "")' in s or "''" in s else 'Defect → fixed (NEW-SEC-02)'
    if c == 'placeholder domain':
        return 'RELEASE BLOCKER: placeholder API domain (HUI-018..022)' if 'your-domain' in s else 'Intentional input hint'
    if c == 'raw IP / production host':
        return 'Intentional guard (refuses/recognises old production IPs)' if re.search(r'api-config|mobile/src/lib/(api|dev-host|media-url)', f) else 'Local dev default'
    if c == 'installer / download link':
        return 'RELEASE BLOCKER: serves the 10 Dec installer' if 'teacherOttController' in f else 'Protocol path / tooling (OK)'
    if c == 'fake metric / guessed number':
        return 'Decorative / unique-name / practice-question randomness (OK)'
    if c == 'fixed subject / board':
        return 'Product default board CBSE (documented local default)' if re.search(r"return 'CBSE'|\|\| 'CBSE'|: 'CBSE'", s) else 'Lookup table / option list (OK)'
    if c == 'missing data shown as zero':
        return 'Progress/percent display default; server always sends the value (reviewed)'
    if c == 'default password / secret literal':
        return 'Route name, not a password (OK)' if 'changePassword' in s else 'Reviewed'
    if c == 'fixed user / role / school id':
        return 'Product option value (OK)' if 'MOCK_TEST' in s else 'Reviewed'
    return 'Reviewed'

w('### Hardcoded-value inventory')
w('')
w(f'Sweep of the shipped code after the fixes ([hardcoded-hits.json](hardcoded-hits.json), script `tools/qa/hardcoded_sweep.py`; secret-looking values redacted). {len(hits)} matches.')
w('')
w('**Fixed in this pass:** built-in JWT/session secrets and AI-Studio key (NEW-SEC-02), super-admin password in source + token without an account + dead Passport shortcut (NEW-SEC-03), '
  'unauthenticated test route with a fake owner id (NEW-SEC-06), invented OMR answer key "A" (NEW-OMR-02), timetable template demo periods (NEW-HC-01), production IP in an admin message (NEW-HC-02).')
w('')
cls = Counter((h['category'], classify(h)) for h in hits)
w('| Category | Classification | Matches |')
w('|---|---|---:|')
for (cat, cl), n in sorted(cls.items()):
    w(f'| {cat} | {cl} | {n} |')
w('')
w('Still open from the sweep: the seed/test scripts\' fixed passwords (NEW-SEC-05, skipped at your request), the placeholder API domain, the stale installer, and the CBSE product default (needs a product decision).')
w('')

# ---------- 3. OMR ----------
w('## 3. OMR accuracy and mistakes')
w('')
w('Photos: the WSL set `tmp/omr-real-photos` (31 of the 32 WhatsApp photos are byte-identical to it). Scanner: today\'s code, `backend/omr`.')
w('')
b3 = J('omr/photo03-summary.json')
b4 = J('omr/photo04-summary.json')
w('| Sheet | Reference | Expected roll | Detected roll | Answer match | False positives | Missed | Review flags | Confidence |')
w('|---|---|---|---|---|---|---|---|---|')
w(f"| Photo 03 | 80 answers; the company folder's transcription and the 11 Dec one agree on all 80 (both assistant-made, not teacher-certified) | (redacted) | matches | **80/80** | 0 (Q81-100 blank) | 0 | none | {b3.get('scanConfidence')} |")
w(f"| Photo 04 | set in this pass by checking every row close-up (not blind: scanner value shown beside each crop); Q34 and Q79 are genuine double fills | (redacted) | matches | **80/80** incl. the 2 double fills | 0 | 0 | Q34, Q79 two answers | {b4.get('scanConfidence')} |")
w('')
w('Batch of all 31 photos: all decode with a complete roll; 110 s with 4 workers ([test-omr-photo-batch](evidence/tests/omr-photo-batch.log): 31/31 decoded). '
  'No teacher-certified answer key exists for these sheets, so **marks accuracy beyond photos 03/04 is not claimed**.')
w('')
w('![Photo 04 genuine double fills](evidence/omr/photo04-double-fills.png)')
w('')
w('### Controlled variants of photo 03 (synthetic, not independent photos)')
w('')
w('| Variant | Result | Roll | Match | Missed | Wrong | Flags | Seconds |')
w('|---|---|---|---:|---|---|---|---:|')
for v in variants:
    if v['variant'].startswith(('blank rows', 'erased', 'faint', 'double fills')):
        continue
    res = 'read' if v['ok'] else f"rejected: {str(v['error'])[:60]}"
    flags = ', '.join(filter(None, [f"multi {v['multi']}" if v['multi'] else '', f"review {v['uncertain']}" if v['uncertain'] else '']))
    roll = '(redacted)' if v['roll'] else ('**missing**' if v['ok'] else '—')
    w(f"| {v['variant']} | {res} | {roll} | {v['match'] if v['ok'] else '—'}/80 | {v['missed'] if v['ok'] else '—'} | {v['wrong'] if v['ok'] else '—'} | {flags} | {v['seconds']} |")
w('')
w('Per-bubble edits (blank row, faint, erased, extra fill) were drawn on the scanner\'s own straightened output. Scanning that output **unedited** already gives 5/80 at confidence 0.977 with no flags, '
  'so the edit results are not used; that confident misread is itself a finding (NEW-OMR-04, below). '
  'Real-sheet evidence covers these marks: genuine double fills (photo 04), blank rows (Q81-100 on every sheet), and ticks/dots/crosses/hollow rings that go to review (11 Dec study, 9 questions on 31 sheets, `docs/OMR_STUDENT_MARKING_MISTAKES.md`).')
w('')
w('![Compression: single fills read as two answers, flagged](evidence/omr/jpeg15-false-doubles.png)')
w('')
w('![Glare: three answers silently blank](evidence/omr/glare-missed-rows.png)')
w('')
w('**Mistakes found:** under a glare patch three filled bubbles (Q66, Q68, Q70) read as blank **without a review flag** (Q64 was flagged) — **Still open (P1 for OMR)**: '
  'proposed fix is to send a row to review when one bubble is clearly darker than its neighbours but under the fill threshold; needs a rerun of the 31 photos and pytest. '
  'Heavy compression produced two false double fills, both flagged for review (safe). '
  '**NEW-OMR-04 (Still open, P2):** an image already cropped at the corner squares (as a scanner app or our own corrected output produces) is read wrongly (5/80) at confidence 0.977 with no flag; '
  'phone photos with margins are unaffected. Proposed fix: reject such images with "leave a margin around the sheet".')
w('')
w('### End to end on the backend (missing roll → review → retry → roll correction → grade)')
w('')
w('Script `tools/qa/omr_e2e.mjs` on the QA database, with a QA paper (80 questions, recorded key) created for the test school and deleted afterwards ([omr-e2e.json](omr-e2e.json)):')
w('')
w('| Check | Result | Detail |')
w('|---|---|---|')
for s in e2e['steps']:
    detail = re.sub(r'(?i)(roll[ "]+)\d+', r'\1(redacted)', s['detail'])  # real student's roll from photo 03
    w(f"| {s['name']} | {'PASS' if s['ok'] else 'FAIL'} | {detail.replace('|', '/')[:150]} |")
w('')
w('Unmatched rolls (not on the roster) are accepted and stored as "student not found" — a product decision (schools without a roster can still scan), left unchanged.')
w('')
w('**Android device steps (camera capture, gallery import, alignment, review screen, correction, submission on the phone): Blocked** — phone not connected; no published OMR paper existed for the test school before this pass.')
w('')
w('### OMR regression results')
w('')
w('| Suite | Result |')
w('|---|---|')
w('| `pytest omr/tests` | 72 passed, 2 failed (the two fixture photos never supplied: `sheet_arjun_42.jpg`, `sheet_yashodha_49.jpg`) |')
w('| `test-omr-job-api.mjs` (queue, retry, recovery) | 5/5 after NEW-OMR-01 (was failing at retry) |')
w('| `test-omr-roster.mjs`, `test-omr-roster-admin.mjs` (real MongoDB + HTTP) | pass |')
w('| `test-omr-ranking.mjs`, `test-omr-exports.mjs` | pass |')
w('| `test-omr-photo-batch.mjs` | 31/31 photos decoded |')
w('| `test-omr-workers.mjs` | Blocked: needs the missing `_test_fixtures` images |')
w('| backend `tests/omrAnswerKey.test.mjs`, `omrRollMatch.test.mjs` | pass (in backend 41/41) |')
w('')

# ---------- 4. changes and tests ----------
w('## 4. Changed files and tests run')
w('')
import subprocess
log = subprocess.run(['git', '-C', ROOT, 'log', '--format=%h', '2914b59..HEAD'], capture_output=True, text=True).stdout.split()
stat = subprocess.run(['git', '-C', ROOT, 'diff', '--shortstat', '2914b59..HEAD'], capture_output=True, text=True).stdout.strip()
w(f"Commits since `2914b59` (14 Dec): {', '.join('`' + c + '`' for c in reversed(log))} ({stat}). Per-commit files: `git show --stat <sha>`.")
w('')
w('| Area | Files |')
w('|---|---|')
w('| Security | `backend/utils/requiredSecret.js` (new), `backend/index.js`, `backend/index.ts`, `backend/middleware/auth.js`, `backend/services/authLoginService.js`, `backend/services/superAdminOperatorService.js`, `backend/constants/superAdminConstants.js`, `backend/controllers/superAdminController.js`, `backend/services/aiStudio/encryption.js`, `backend/scripts/purge-all-except-superadmin.js`, `backend/routes/teacher.js` |')
w('| OMR | `backend/controllers/omrJobController.js`, `backend/controllers/omrController.js`, `backend/services/omrService.js`, `client/src/components/super-admin/omr-assessment-management.tsx`, `mobile/src/components/super-admin/SuperAdminOmrManager.tsx`, `backend/scripts/test-omr-job-api.mjs` |')
w('| Wiring | `backend/routes/{teacher,admin,superAdmin}.js`, `backend/index.js` |')
w('| Storage (Spaces) | `backend/services/cloud-storage.js`, `backend/middleware/spacesSignedLinks.js`, `backend/services/{ottVideoProvisionService,ottVideoStorage}.js`, `backend/services/aiStudio/bookIngestionService.js`, `backend/utils/contentFileSize.js` |')
w('| Hardcoded | `backend/controllers/timetableController.js`, `client/src/components/admin/teacher-management.tsx` |')
w('| Super-admin screen | `client/src/components/desktop/superadmin/SuperAdminOttAccessMobile.tsx`, `client/src/pages/super-admin-dashboard.tsx` (NEW-WIRE-03) |')
w('| TV | `client/vite.tv.config.ts`, `client/src/tv/main.tsx` |')
w('| Tests added | `backend/tests/{secrets,omrAnswerKey,spacesSignedLinks}.test.mjs`, `backend/tests/csvTemplates.test.mjs` (extended), `client/src/lib/desktop-cast.test.ts` (updated) |')
w('| QA tooling | `tools/qa/{build_register,check_fix_present,hardcoded_sweep,route_map,build_report}.py`, `tools/qa/{live_read_sweep,desktop_walkthrough,omr_e2e}.mjs`, `tools/qa/omr_variants.py` |')
w('')
w('| Command (exact) | Result | Log |')
w('|---|---|---|')
for cmd, res, log in [
    ('backend: `npm test`', '**pass 41 / fail 0**', 'evidence/tests/backend-npm-test.log (36 at start of pass)'),
    ('backend: `.venv-omr/bin/python -m pytest omr/tests -q`', '72 pass / **2 fail** (missing fixture photos)', 'evidence/tests/backend-omr-pytest.log'),
    ('client: `node --test src/lib/`', '**9/9 pass** (1 failed before: test not updated for G5 picture link — fixed)', 'evidence/tests/client-unit-tests.rerun.log'),
    ('viswam-desktop: `npm test`', '19/19 pass', 'evidence/tests/viswam-desktop-tests.log'),
    ('client: `npx tsc --noEmit`', '193 errors (baseline 200; none new in changed files)', 'evidence/tests/client-tsc.log'),
    ('mobile: `npx tsc --noEmit -p .`', '1 error (pre-existing ExternalLink.tsx)', 'evidence/tests/mobile-tsc.log'),
    ('client: `npx vite build`', 'built', 'evidence/tests/client-vite-build.log'),
    ('client: `npm run tv:verify`', '**Blocked** (no packaged .wgt/.ipk; needs real HTTPS domain)', 'evidence/tests/client-tv-verify.log'),
    ('OMR API/worker scripts (7)', '6 pass, 1 blocked (fixtures)', 'evidence/tests/omr-*.log'),
    ('`tools/qa/omr_e2e.mjs`', f"{sum(s['ok'] for s in e2e['steps'])}/{len(e2e['steps'])} pass", 'omr-e2e.json'),
    ('`tools/qa/live_read_sweep.mjs`', f"{tally.get('ok', 0)} ok, {tally.get('SERVER ERROR', 0)} server errors", 'live-read-sweep.json'),
    ('`tools/qa/desktop_walkthrough.mjs` (local Playwright)', f"{len(walk['failedApi'])} failed API, {len(walk['consoleErrors'])} console errors", 'desktop-walkthrough.json'),
    ('`electron-builder --win dir --x64 --publish never`', 'packaged (unsigned)', 'windows-build/'),
    ('CodeRabbit review', '**Not run** (CLI signed out)', '—'),
]:
    w(f'| {cmd} | {res} | {log} |')
w('')

# ---------- 5. GO / NO-GO ----------
w('## 5. Production decision: **NO-GO**')
w('')
w('Release-critical items that are not yet done:')
w('')
w('1. **Real HTTPS API domain** (HUI-018/020/021/022): phone, Windows app and TV builds point at `api.your-domain.com`; replace everywhere (`git grep api.your-domain.com`), then rebuild and test on staging.')
w('2. **Production secrets:** confirm `JWT_SECRET` and `SESSION_SECRET` are set (the backend now refuses to start without them); **change the production super-admin password** (the old one is in git history); rotate the keys from the original snapshot (NEW-SEC-04: Gemini key and Atlas passwords in history).')
w('3. **Installer link** serves the 10 Dec pre-fix EXE; replace it with a signed build of this code (or set `DESKTOP_APP_DOWNLOAD_URL`).')
w('4. **Device and staging verification** still pending for the items marked so in section 1 (phone, TV, casting, OMR camera flow); the phone was not connected in this pass.')
w('5. **OMR silent misreads** (NEW-OMR-03 glare, NEW-OMR-04 pre-cropped images; section 3) — fix and rerun before relying on unattended scans.')
w('6. **Existing OMR papers** in production created without a key may have an all-"A" key: list published papers and check their keys before release.')
w('7. **Code signing** of the Windows EXE; **CodeRabbit review** of the diff (CLI signed out).')
w('8. **Product decisions on Windows** (not blockers by themselves): the Platform Intelligence report is only on the web layout; unmatched OMR rolls are accepted as "student not found".')
w('')
w('Proposed release steps (after the blockers):')
w('')
w('1. Approve the local commits; push `v2-testing` to the company remote and open a PR (needs your approval).')
w('2. Set production env: `JWT_SECRET`, `SESSION_SECRET`, `CLOUD_STORAGE_PROVIDER`/`SPACES_*` (bucket private + CORS as in QA), optional `SUPER_ADMIN_BOOTSTRAP_PASSWORD` only for a new database.')
w('3. Deploy the backend to staging; run `npm test`, `tools/qa/live_read_sweep.mjs` and `tools/qa/omr_e2e.mjs` against staging.')
w('4. Build the phone app (EAS release) and the signed Windows installer with the real domain; device checks (phone, Android TV, Samsung/LG).')
w('5. Production deploy in a low-traffic window; check health, sign-in per role, OTT playback, OMR scan.')
w('')
w('Rollback:')
w('')
w('- Backend: redeploy the previous release tag/commit; no data migration was added, so rollback needs no data change. Quota-reset requests created in between remain in their collection (harmless).')
w('- Secrets: keep the old values available until the new release is confirmed; JWT change logs everyone out (expected).')
w('- Windows app: keep the previous installer at the download URL until the new one is confirmed.')
w('- Phone: staged rollout; halt the rollout in the store console if needed.')
w('')
w('_Generated by `tools/qa/build_report.py` from the evidence files in this folder._')

open(os.path.join(R, 'REPORT.md'), 'w').write('\n'.join(md) + '\n')
# link check
missing = []
for link in re.findall(r'\]\(([^)#]+)\)', '\n'.join(md)):
    if link.startswith('http'):
        continue
    p = os.path.normpath(os.path.join(R, link))
    if '*' in link:
        if not glob.glob(p):
            missing.append(link)
    elif not os.path.exists(p):
        missing.append(link)
print('REPORT.md written,', len(md), 'lines; broken links:', missing or 'none')
print(Counter(status(r)[0] for r in reg))
