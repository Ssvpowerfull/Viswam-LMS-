"""Finding register for the production QA report.

Joins the audit PDF text (tools/qa/audit.txt, parsed by parse_audit.py) with the hand-kept tracker
(docs/QA_FIX_TRACKER.md) and the commit history, and writes register.json for build_report.py.
Usage: python3 -I tools/qa/build_register.py <out_dir>
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out_dir = sys.argv[1]
os.makedirs(out_dir, exist_ok=True)

subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'tools/qa/parse_audit.py'),
                os.path.join(ROOT, 'tools/qa/audit.txt'), os.path.join(out_dir, 'audit-rows.json')],
               check=True, stdout=subprocess.DEVNULL)
rows = json.load(open(os.path.join(out_dir, 'audit-rows.json')))

# PDF page of each ID: the page marker in force where the ID's line appears.
text = open(os.path.join(ROOT, 'tools/qa/audit.txt'), encoding='utf-8', errors='replace').read()
page_of, page = {}, 0
for line in text.splitlines():
    m = re.match(r'=====PAGE (\d+)=====', line)
    if m:
        page = int(m.group(1))
        continue
    m = re.match(r'^((?:HUI|C|S|V|AUD|OMR)-[A-Z0-9]+) \|', line)
    if m and m.group(1) not in page_of:
        page_of[m.group(1)] = page
page_of['HUI-103'] = next(int(p) for p, chunk in re.findall(r'=====PAGE (\d+)=====(.*?)(?======PAGE|\Z)', text, re.S)
                          if 'HUI-103 (proposed)' in chunk)

# Derived rows: the OMR section's open work items and the appendix's three unannotated files.
derived = [
    ('OMR-02', 'Same-sheet answer extraction unstable across captures', 'OMR (derived)', 'P2', 'Mobile+backend/teacher', 9),
    ('OMR-03', 'Roll-grid registration unstable', 'OMR (derived)', 'P2', 'Mobile+backend/teacher', 9),
    ('OMR-04', 'Confidence flat at 0.78', 'OMR (derived)', 'P2', 'Backend/teacher', 8),
    ('OMR-05', 'Full scan 6-7 s; 2-3 s live target unmeasured', 'OMR (derived)', 'P2', 'Mobile+backend/teacher', 9),
    ('APX-01', 'SuperAdminOttAccessMobile.tsx reviewed without a note', 'Appendix (unannotated)', '-', 'Web/super-admin', 27),
    ('APX-02', 'mobile/app/super-admin/ott-access.tsx reviewed without a note', 'Appendix (unannotated)', '-', 'Mobile/super-admin', 27),
    ('APX-03', 'mobile/src/components/OttSchoolAccessEditor.tsx reviewed without a note', 'Appendix (unannotated)', '-', 'Mobile/super-admin', 27),
]
for rid, title, cat, prio, plat, pg in derived:
    rows.append(dict(id=rid, title=title, category=cat, priority=prio, platform=plat, body=''))
    page_of[rid] = pg

# Tracker status per ID.
tracker = {}
for line in open(os.path.join(ROOT, 'docs/QA_FIX_TRACKER.md'), encoding='utf-8'):
    cells = [c.strip() for c in line.split('|')]
    if len(cells) > 6 and re.match(r'^[A-Z][A-Z0-9]*(-[A-Z0-9]+)+$', cells[1]):
        tracker[cells[1]] = dict(files=cells[4], status=cells[-2])

# Commits whose message names the ID (word-bounded), oldest first.
# Full messages: batch commits list their IDs in the body, not the title.
raw_log = subprocess.run(['git', '-C', ROOT, 'log', '--reverse', '--format=%h%x09%B%x1e'], capture_output=True,
                         text=True, check=True).stdout
log = [e.strip().replace('\n', ' ') for e in raw_log.split('\x1e') if e.strip()]
def ids_in(message):
    """IDs a commit message names, expanding shorthand: HUI-024/025/S04 and AUD-01..05 / HUI-001..HUI-005."""
    found = set()
    for prefix, first, rest in re.findall(r'\b([A-Z]+)-([A-Z]?\d+)((?:/[A-Z]?\d+)*)', message):
        found.add(f'{prefix}-{first}')
        found.update(f'{prefix}-{x}' for x in rest.split('/') if x)
    for prefix, letter, a, b in re.findall(r'\b([A-Z]+)-([A-Z]?)(\d+)\.\.(?:[A-Z]+-)?[A-Z]?(\d+)', message):
        width = len(a)
        found.update(f'{prefix}-{letter}{n:0{width}d}' for n in range(int(a), int(b) + 1))
    if 'suspected' in message.lower():  # 'suspected rows S01/S02/S05 fixed, S03 not confirmed'
        found.update(f'HUI-{x}' for x in re.findall(r'\bS0\d\b', message))
    return found

commit_ids = [(e.split('\t', 1)[0], ids_in(e.split('\t', 1)[1])) for e in log]

def commits_for(rid):
    return [sha for sha, ids in commit_ids if rid in ids]

def split_platform(p):
    parts = [s.strip() for s in p.split('/')]
    role = parts[-1] if len(parts) > 1 and parts[-1].lower() in (
        'student', 'teacher', 'admin', 'super admin', 'super-admin', 'school admin', 'all', 'parent') else ''
    return '/'.join(parts[:-1]) if role else p, role

register = []
for r in rows:
    plat, role = split_platform(r.get('platform', ''))
    t = tracker.get(r['id'], {})
    register.append(dict(id=r['id'], title=r['title'], section=r['category'], severity=r['priority'],
                         page=page_of.get(r['id']), platform=plat, role=role,
                         tracker_status=t.get('status', 'NOT IN TRACKER'), files=t.get('files', ''),
                         commits=commits_for(r['id'])))
assert len(register) == 132, len(register)
assert all(x['page'] for x in register), [x['id'] for x in register if not x['page']]
json.dump(register, open(os.path.join(out_dir, 'register.json'), 'w'), indent=1)
missing = [x['id'] for x in register if x['tracker_status'] == 'NOT IN TRACKER']
print('register rows', len(register), '| not in tracker:', missing or 'none',
      '| without a commit:', [x['id'] for x in register if not x['commits']])
