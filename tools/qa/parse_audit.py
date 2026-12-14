"""Parse SkillHour audit text into structured rows; asserts category counts."""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
raw = open(src, encoding='utf-8', errors='replace').read()
lines = [l for l in raw.splitlines()
         if not l.startswith('Confidential | SkillHour') and not l.startswith('=====PAGE')]
text = '\n'.join(lines)

START = re.compile(r'^(HUI-(?:\d{3}|S\d\d)|C-0\d|S-0\d|V-0\d|V-S0\d|AUD-0\d|OMR-0\d) \| (.*)$', re.M)
SECTION = re.compile(r'^(Misleading UI / UX \(15\)|Incorrect calculations / logic \(5\)|API & storage error handling \(63\)|'
                     r'Security & authentication \(7\)|Suspected UI findings \(7\)|11 direct hardcoded findings|'
                     r'HUI-103 \(proposed\)|PART A / COMPANY REQUIREMENT 0\d|PART B / ADDITIONAL OBSERVATIONS|'
                     r'Other casting/audio findings|Related screen findings)', re.M)
marks = sorted([(m.start(), 'S', m.group(1)) for m in SECTION.finditer(text)] +
               [(m.start(), 'E', m) for m in START.finditer(text)], key=lambda x: x[0])
CAT = {'Misleading': 'Misleading UI', 'Incorrect': 'Calculation/Logic', 'API &': 'API/Storage handling',
       'Security': 'Security/Auth', 'Suspected': 'Suspected', '11 direct': 'Hardcoded UI'}
section, rows = None, []
for i, (pos, kind, val) in enumerate(marks):
    if kind == 'S':
        section = next((v for k, v in CAT.items() if val.startswith(k)), None)
        continue
    end = marks[i + 1][0] if i + 1 < len(marks) else len(text)
    body = text[val.end():end].strip()
    if 'APPENDIX / VERIFICATION' in body:
        body = body.split('APPENDIX / VERIFICATION')[0].strip()
    rid, title = val.group(1), val.group(2).strip()
    if rid.startswith('HUI-'):
        cat = section
    elif rid.startswith(('C-', 'S-')):
        cat = 'Casting'
    elif rid.startswith('V-'):
        cat = 'Volume/Audio'
    elif rid.startswith('AUD-'):
        cat = 'TV D-pad navigation'
    else:
        cat = 'OMR'
    prio = re.search(r'Priority: ([^;]+);', body)
    plat = re.search(r'Platform / role: (.+)', body)
    if not prio:
        m = re.match(r'(P\d)', title)
        prio_v = m.group(1) if m else ''
    else:
        prio_v = prio.group(1).strip()
    rows.append(dict(id=rid, title=title, category=cat, priority=prio_v,
                     platform=plat.group(1).strip() if plat else '', body=' '.join(body.split())))
# HUI-103 is a narrative block, not an "ID | title" entry
rows.append(dict(id='HUI-103', title='OTT School Total / Peak Per-User Usage shows 0 (monthly download tracking)',
                 category='OTT quota tracking', priority='P2 (candidate)', platform='Web/Electron/Super Admin',
                 body=' '.join(text[text.index('HUI-103 (proposed)'):text.index('Related screen findings')].split())))
ids = [r['id'] for r in rows]
assert len(ids) == len(set(ids)), [i for i in ids if ids.count(i) > 1]
from collections import Counter
c = Counter(r['category'] for r in rows)
expect = {'Hardcoded UI': 11, 'Misleading UI': 15, 'Calculation/Logic': 5, 'API/Storage handling': 63,
          'Security/Auth': 7, 'Suspected': 7, 'OTT quota tracking': 1, 'Casting': 6, 'Volume/Audio': 4,
          'TV D-pad navigation': 5, 'OMR': 1}
assert dict(c) == expect, dict(c)
hui = [i for i in ids if re.fullmatch(r'HUI-\d{3}', i)]
assert 'HUI-085' not in hui and len(hui) == 102, len(hui)  # 101 confirmed + HUI-103
json.dump(rows, open(out, 'w'), indent=1)
print('OK', len(rows), dict(c))
