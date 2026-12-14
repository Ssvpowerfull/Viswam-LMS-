"""Generate docs/QA_FIX_TRACKER.md and docs/REQUIREMENTS_MAP.md (per-finding section) from parsed audit rows."""
import json, re, sys, collections

rows = json.load(open(sys.argv[1])); helpers = json.load(open(sys.argv[2])); docs = sys.argv[3]; frag = sys.argv[4]

P1 = {'HUI-074', 'HUI-018', 'HUI-020', 'HUI-021', 'HUI-022', 'HUI-012', 'HUI-014'}
REQ1 = {'HUI-001', 'HUI-002', 'HUI-003', 'HUI-004', 'HUI-005', 'HUI-013', 'HUI-015', 'HUI-033', 'HUI-036', 'HUI-067', 'HUI-099', 'HUI-103'}
def phase(r):
    i, c = r['id'], r['category']
    if i in P1: return '1'
    if i in REQ1: return '2-R1'
    if c == 'Casting': return '2-R2'
    if c == 'Volume/Audio': return '2-R3'
    if c == 'TV D-pad navigation': return '2-R4'
    if c == 'OMR': return '2-R5'
    if c == 'API/Storage handling': return '3'
    return '4'

CONNECT = set('preview PDF export web mirror import path contract caller callers helper helpers display route used by backend '
              'consumers shared platform source parser hook model and also Native extension: extension evidence: Native '
              'Library: Admin list (same directory). same directory). (same directory) Mobile scanner See'.split())
PATHISH = re.compile(r'^[\w.\-\[\]{},+/:;()]*(\.(tsx|ts|json|js|cjs|mjs|py|html|kt|xml)|\d)[\w:,;\-+().]*$')

def split_hui(body):
    b = body.split('Source:', 1)[1] if 'Source:' in body else body
    toks, i = b.split(' '), 0
    while i < len(toks) and (PATHISH.match(toks[i]) or toks[i] in CONNECT or toks[i] in (';', ',', '+', '')):
        i += 1
    finding = ' '.join(toks[i:])
    native = ''
    m = re.search(r'Native extension', finding)
    if m:
        native = finding[m.start():]; finding = finding[:m.start()]
    fix = ''
    fm = re.search(r'Fix: (.*)', finding)
    if fm:
        fix = fm.group(1).strip(); finding = finding[:fm.start()]
    impact = ''
    im = re.search(r'Impact: (.*)', finding)
    if im:
        impact = im.group(1).strip(); finding = finding[:im.start()]
    return finding.strip(), impact, fix, native

def split_named(body):
    def grab(k, nxt):
        m = re.search(k + r':? (.*?)(?=' + '|'.join(nxt) + r'|$)', body)
        return m.group(1).strip() if m else ''
    f = grab('Finding', ['Recommended action', 'Verification', 'Existing implementation'])
    if not f and 'Confirmed source defect' in body:
        f = grab('Confirmed source defect', ['Source:'])
    a = grab('Recommended action', ['Verification', 'mobile/', 'client/', 'backend/'])
    v = grab('Verification', ['mobile/', 'client/', 'backend/', 'Additional', 'V-S01', 'Native video'])
    return f, a, v

DEVICE_HINT = re.compile(r'Android|iOS|TV|Tizen|webOS|Windows desktop', re.I)
def verify(r, phase_):
    c, i, plat = r['category'], r['id'], r['platform']
    mob = any(x['path'].startswith('mobile/') for x in r['refs'])
    web = any(x['path'].startswith('client/') for x in r['refs'])
    if c == 'Security/Auth':
        if i == 'HUI-074': return '[LOCAL] node:test: public /register rejects role admin/teacher/super-admin (400) and creates student only; client selector removed'
        if i == 'HUI-012': return '[LOCAL] route-guard test: no token / student / admin → redirected; verified super-admin via /api/auth/me → renders'
        if i == 'HUI-014': return '[LOCAL] templates header-only or invalid placeholders; import test rejects unchanged example rows'
        return '[LOCAL] `git grep http://68.183.90.4` = 0 in prod configs + build guard fails on http:// prod URL; [STAGING] HTTPS origin reachable'
    if c == 'Casting': return '[LOCAL] unit/integration on cast lifecycle; [DEVICE] ' + split_named(r['body'])[2]
    if c == 'Volume/Audio': return '[LOCAL] typecheck + control unit; [DEVICE] ' + split_named(r['body'])[2]
    if c == 'TV D-pad navigation': return '[LOCAL] browser keyboard test (Arrow*/Enter/Back) at 1/2/3/4-col viewports; [DEVICE] Tizen/webOS remote'
    if c == 'OMR': return '[LOCAL] pytest + overlay state unit; [DEVICE] phone capture'
    if c == 'OTT quota tracking': return '[LOCAL] backend test: new entitlement, month rollover, repeat download, missing vs zero; [STAGING] authorized test school'
    if c == 'API/Storage handling':
        out = []
        if web: out.append('[LOCAL] 4-state matrix (200 data / 200 empty / 500+network → error+Retry / Retry→200) on web screen')
        if mob: out.append('[LOCAL] helper unit (non-OK → error, not []) + tsc; [DEVICE] native screen')
        return '; '.join(out) or '[LOCAL] 4-state matrix'
    if mob and not web: return '[LOCAL] unit/tsc; [DEVICE] native screen'
    return '[LOCAL] unit + browser screenshot' + ('; [DEVICE] native screen' if mob else '')

def files_cell(r):
    seen = []
    for x in r['refs']:
        if x['path'] not in seen: seen.append(x['path'])
    return '<br>'.join(f'`{p}`' for p in seen)

def shot(r, ph):
    web = any(x['path'].startswith('client/') for x in r['refs'])
    if ph == '2-R5' or not web: return 'n/a (device)'
    return f'screenshots/{r["id"]}-before.png<br>screenshots/{r["id"]}-after.png'

def cell(s, n=260):
    s = (s or '').replace('|', '\\|').strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0] + '…'

# derived rows (not in PDF as separate IDs)
derived = [
 dict(id='OMR-02', category='OMR (derived)', priority='P2', title='Geometry / rectification drift', files=['backend/omr/scanner.py', 'backend/omr/perspective_correction.py', 'backend/omr/template_alignment.py'],
      rc='Corrected bubble sampling centers drift up to 20.57 px (median 8.52, p90 14.05) across same-sheet captures; 31 variants → 31 answer maps (PDF p.8-9).',
      fix='Validate rectification + regional bubble-grid residuals vs template; reject/flag captures whose residual exceeds a calibrated bound instead of reading them.',
      ver='[LOCAL] pytest + regression runner: per-capture residual (px), same-sheet agreement %; [BLOCKED] fixtures + ground-truth key'),
 dict(id='OMR-03', category='OMR (derived)', priority='P2', title='Independent roll-grid registration', files=['backend/omr/roll_grid.py', 'backend/omr/roll_number_detector.py', 'backend/omr/scanner.py'],
      rc='Zero roll/field anchors across three captures despite align_trusted=true; roll read 10 / 50 / 003 for one sheet (PDF p.9).',
      fix='Register the roll grid independently of the answer grid; when anchors are missing or digits ambiguous, return review-required instead of a roll value.',
      ver='[LOCAL] test_roll_grid + new same-sheet roll agreement test; [BLOCKED] fixtures'),
 dict(id='OMR-04', category='OMR (derived)', priority='P2', title='Confidence calibration', files=['backend/omr/confidence.py', 'backend/omr/scanner.py'],
      rc='Confidence 0.78 on all 31 variants (low-resolution cap), so it does not separate good from bad reads (PDF p.8; scanner.py:2288-2292).',
      fix='After geometry fix, derive confidence from residual + mark margins; remove the flat cap; calibrate against labelled captures.',
      ver='[LOCAL] confidence vs agreement correlation on labelled set; [BLOCKED] labels'),
 dict(id='OMR-05', category='OMR (derived)', priority='P2', title='Latency profiling (live vs full scan)', files=['backend/omr/scanner.py', 'backend/services/omrScanService.js', 'mobile/src/components/omr/scanner/CameraEngine.ts'],
      rc='Full scan median 6.69-7.49 s (outlier 37.21 s); normalization 2.81 s + ring alignment 2.29 s dominate; 2-3 s live target unmeasured on device (PDF p.8-9).',
      fix='Stage timers in worker output (cold/warm); keep live detect separate from full grade; optimise only measured hot stages.',
      ver='[LOCAL] stage-by-stage timing table (p50/p95 warm/cold); [DEVICE] live detect p50/p95 on real phones'),
 dict(id='APX-01', category='Appendix (unannotated)', priority='Review', title='Reviewed row without note', files=['client/src/components/desktop/superadmin/SuperAdminOttAccessMobile.tsx'],
      rc='Marked reviewed in source audit with no note (PDF p.27).', fix='Re-review against the 4-state contract and HUI-006/007/008/048 patterns; log findings or "no defect".', ver='[LOCAL] review note + screenshot if defect'),
 dict(id='APX-02', category='Appendix (unannotated)', priority='Review', title='Reviewed row without note', files=['mobile/app/super-admin/ott-access.tsx'],
      rc='Marked reviewed in source audit with no note (PDF p.27).', fix='Re-review; log findings or "no defect".', ver='[LOCAL] review note; [DEVICE] if defect'),
 dict(id='APX-03', category='Appendix (unannotated)', priority='Review', title='Reviewed row without note', files=['mobile/src/components/OttSchoolAccessEditor.tsx'],
      rc='Marked reviewed in source audit with no note (PDF p.27).', fix='Re-review; log findings or "no defect".', ver='[LOCAL] review note; [DEVICE] if defect'),
]
new_sec = [
 dict(id='NEW-SEC-01', category='Security/Auth (NOT in PDF)', priority='P0 proposed', title='Unauthenticated /api/debug/* routes', files=['backend/index.js'],
      rc='`POST /api/debug/fix-user` (index.js:3149) creates a user or resets ANY existing user\'s password with no auth (defaults role admin, returns the password); `/api/debug/users`, `/create-user`, `/create-test-*` also unauthenticated. No NODE_ENV gate.',
      fix='Delete the /api/debug/* handlers (or mount only when NODE_ENV=development AND bound to localhost). Needs your approval — not in PDF scope.',
      ver='[LOCAL] node:test: every /api/debug/* → 404 in production mode; [STAGING] confirm 404 on deployed API (read-only HEAD/GET by you, not me)'),
 dict(id='NEW-SEC-02', category='Security/Auth (NOT in PDF)', priority='P1 proposed', title='JWT secret falls back to a public literal', files=['backend/index.js', 'backend/middleware/auth.js', 'backend/services/authLoginService.js', 'backend/server.js'],
      rc="`process.env.JWT_SECRET || 'your-secret-key'` in 20 places (index.js ×16, index.ts, server.js, middleware/auth.js, services/authLoginService.js); if the env var is ever missing, anyone can mint a super-admin token.",
      fix='Read the secret once from one module; refuse to start in production when JWT_SECRET is unset.',
      ver='[LOCAL] startup test: production + no JWT_SECRET → exits non-zero'),
]

phases = collections.OrderedDict([('1', 'Phase 1 — P1 Security & Auth'), ('2-R1', 'Phase 2 · Req 1 — Hardcoded UI + OTT quota'),
    ('2-R2', 'Phase 2 · Req 2 — Casting'), ('2-R3', 'Phase 2 · Req 3 — Volume / Audio'), ('2-R4', 'Phase 2 · Req 4 — TV D-pad navigation'),
    ('2-R5', 'Phase 2 · Req 5 — OMR scanning'), ('3', 'Phase 3 — API & storage error handling (63)'),
    ('4', 'Phase 4 — Misleading UI (15), Calculations (5), Suspected (7), Appendix (3)')])
by = collections.defaultdict(list)
for r in rows:
    if r['id'] == 'OMR-01':  # PDF block also carries p.8-9 pipeline refs; those belong to derived OMR-02..05
        r['refs'] = [x for x in r['refs'] if 'Overlay' in x['path'] or 'OmrDocumentScanner' in x['path']]
    by[phase(r)].append(r)
for d in derived:
    by['2-R5' if d['id'].startswith('OMR') else '4'].append(d)
by['1'] = new_sec + by['1']

HDR = '| ID | Category | Priority | Files | Root Cause | Planned Fix | Verification Method | CodeRabbit Status | Screenshot Path | Status |\n|---|---|---|---|---|---|---|---|---|---|\n'
out = ['# QA Fix Tracker — SkillHour / Viswam LMS V2 (`v2-testing`)\n',
       'Source of truth for every audit ID. Generated once from `SkillHour_Consolidated_QA_Audit_Report.pdf` by `tools/qa/parse_audit.py` + `tools/qa/gen_docs.py`, **hand-maintained from here** (the generator refuses to overwrite it) (counts asserted: 101 confirmed + 7 suspected + HUI-103 = 109 UI items; HUI-085 is a gap in the source register). Update the row after every batch.\n',
       '- **Verification tags:** `[LOCAL]` provable in this workspace · `[DEVICE]` needs physical hardware · `[STAGING]` needs an authorized staging/test environment · `[BLOCKED]` needs an input you have not supplied yet.',
       '- **Files** lists every file the PDF cites for the item, including "Native extension" twins. Line ranges and current symbols are in [REQUIREMENTS_MAP.md](REQUIREMENTS_MAP.md).',
       '- **Status values:** `Open` → `In progress` → `Fixed (local)` → `Verified (local)` → `Needs device/staging QA` → `Done`. Nothing is fixed yet (Stage 1 is read-only).',
       '- Rows marked **NOT in PDF** / **derived** were added during Stage 0 and need your approval before any work.\n']
counts = collections.Counter()
for key, title in phases.items():
    items = by[key]
    out.append(f'\n## {title} — {len(items)} items\n\n' + HDR)
    for r in items:
        counts[key] += 1
        if 'refs' in r:
            ph = key
            if r['category'] in ('Casting', 'Volume/Audio', 'TV D-pad navigation', 'OMR'):
                f, a, v = split_named(r['body'])
                rc, fx = f, a
                if r['id'] == 'OMR-01':
                    rc = 'Green fill and "Sheet locked - capturing..." depend only on document visibility + a quadrilateral, not real capture readiness.'
                    fx = 'Separate sheet-found / aligned / ready / capturing states; show green "ready" only when the capture gates pass.'
            elif r['id'] == 'HUI-103':
                rc = ('Peak/total are dynamic backend sums of current-month OttDownload entitlement bytes; a persistent per-user/video entitlement '
                      'is reused in later months, counts bytes at creation not completed transfer — so a month can legitimately read 0 B.')
                fx = 'Confirm quota policy; if transfers must count, separate monthly transfer accounting from persistent entitlements; distinguish missing data from valid zero.'
            else:
                fnd, imp, fx, nat = split_hui(r['body'])
                rc = fnd + (f' Impact: {imp}' if imp else '')
                if nat: fx = (fx + ' + same fix in native extension(s).').strip()
            files = files_cell(r)
            pr = r['priority'] or ''
            out.append(f"| {r['id']} | {r['category']} | {cell(pr,20)} | {files} | {cell(rc)} | {cell(fx,220)} | {cell(verify(r, ph),240)} | Pending | {shot(r, ph)} | Open |")
        else:
            files = '<br>'.join(f'`{p}`' for p in r['files'])
            web = any(p.startswith('client/') for p in r['files'])
            out.append(f"| {r['id']} | {r['category']} | {r['priority']} | {files} | {cell(r['rc'],320)} | {cell(r['fix'],260)} | {cell(r['ver'],240)} | Pending | {'screenshots/'+r['id']+'-before.png' if web else 'n/a'} | Open |")
total = sum(counts.values())
out.insert(6, f'\n**Totals:** {total} rows = 109 UI/quota (incl. 7 suspected) + 6 casting + 4 volume/audio + 5 navigation + OMR-01 + 4 derived OMR + 3 appendix + 2 new security (not in PDF).\n')
import os
tracker = f'{docs}/QA_FIX_TRACKER.md'
if os.path.exists(tracker) and '--force-tracker' not in sys.argv:
    print('tracker exists: NOT overwritten (hand-maintained; pass --force-tracker to regenerate)')
else:
    open(tracker, 'w').write('\n'.join(out) + '\n')
print('tracker rows', total, dict(counts))

# --- requirements map: per-finding refs with current enclosing symbols
rm = []
for key, title in phases.items():
    rm.append(f'\n### {title}\n')
    for r in by[key]:
        if 'refs' not in r:
            rm.append(f"- **{r['id']}** — {r['title']}: " + ', '.join(f'`{p}`' for p in r['files']))
            continue
        rm.append(f"- **{r['id']}** — {r['title']} · *{r['priority']}* · {r['platform']}")
        for x in r['refs']:
            sym = f" → `{x['symbol']}`" if x['symbol'] else ''
            ln = f":{x['lines']}" if x['lines'] else ''
            rm.append(f"  - `{x['path']}{ln}`{sym}")
open(f'{frag}/reqmap_findings.md', 'w').write('\n'.join(rm) + '\n')

# --- overlap table: same file touched by >1 phase
fp = collections.defaultdict(set)
for key in phases:
    for r in by[key]:
        for p in ([x['path'] for x in r['refs']] if 'refs' in r else r['files']):
            fp[p].add((key, r['id']))
ov = ['| File | Phases → IDs |', '|---|---|']
for p, s in sorted(fp.items(), key=lambda kv: -len({k for k, _ in kv[1]})):
    ks = {k for k, _ in s}
    if len(ks) > 1:
        grp = collections.defaultdict(list)
        for k, i in sorted(s): grp[k].append(i)
        ov.append(f'| `{p}` | ' + ' · '.join(f"P{k}: {', '.join(v)}" for k, v in grp.items()) + ' |')
open(f'{frag}/overlap.md', 'w').write('\n'.join(ov) + '\n')
print('overlap files', len(ov) - 2)

# --- helper risk table
hh = ['| Helper | File | Callers (git grep, whole package) | IDs |', '|---|---|---|---|']
for h in sorted(helpers, key=lambda h: -len(h['callers'])):
    if len(h['callers']) >= 2:
        hh.append(f"| `{h['helper']}` | `{h['path']}` | {len(h['callers'])} | {', '.join(h['ids'])} |")
open(f'{frag}/helpers.md', 'w').write('\n'.join(hh) + '\n')
