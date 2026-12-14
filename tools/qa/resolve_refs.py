"""Resolve every file:line cited per audit row to repo paths + enclosing symbol (current snapshot)."""
import json, os, re, subprocess, sys

rows_path, repo, out = sys.argv[1], sys.argv[2], sys.argv[3]
rows = json.load(open(rows_path))
files = subprocess.run(['git', '-C', repo, 'ls-files'], capture_output=True, text=True).stdout.split()
by_base = {}
for f in files:
    by_base.setdefault(os.path.basename(f), []).append(f)

EXT = r'(?:tsx|ts|json|js|cjs|mjs|py|html|kt|xml)(?![A-Za-z])'
REF = re.compile(r'((?:[\w.\-\[\]{},+]+/)*[\w.\-\[\]{},+]+\.' + EXT + r')((?::[\d ,\-]+)*)')
SYM = re.compile(r'^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+(\w+)|(?:const|let)\s+(\w+)\s*[:=]|class\s+(\w+)|def\s+(\w+)|app\.(?:get|post|put|patch|delete|use)\(\s*[\'"]([^\'"]+))')

def expand(p):
    m = re.search(r'\{([^}]+)\}', p)
    if not m:
        return [p]
    return [x for alt in m.group(1).split(',') for x in expand(p[:m.start()] + alt + p[m.end():])]

def resolve(p, last_dir):
    if p in files:
        return p
    cand = [f for f in files if f.endswith('/' + p)] or by_base.get(os.path.basename(p), [])
    if len(cand) == 1:
        return cand[0]
    if last_dir:
        near = [c for c in cand if c.startswith(last_dir)]
        if len(near) == 1:
            return near[0]
        top = last_dir.split('/')[0] + '/'
        near = sorted((c for c in cand if c.startswith(top)), key=len)
        if near:
            return near[0]
    return None

cache = {}
def symbol_at(path, line):
    if path not in cache:
        try:
            cache[path] = open(os.path.join(repo, path), encoding='utf-8', errors='replace').read().splitlines()
        except OSError:
            cache[path] = []
    src = cache[path]
    if not src:
        return None, 0
    if line > len(src):
        return 'BEYOND-EOF', len(src)
    inner = outer = None
    for i in range(line - 1, -1, -1):
        m = SYM.match(src[i])
        if not m:
            continue
        name = next(g for g in m.groups() if g)
        inner = inner or name
        if not src[i][:1].isspace():
            outer = name
            break
    if not inner:
        return '(module)', len(src)
    return (outer if outer == inner or not outer else f'{outer} › {inner}'), len(src)

unresolved = []
for r in rows:
    refs, last_dir = [], None
    for m in REF.finditer(r['body']):
        raw_path, lines = m.group(1), m.group(2)
        if raw_path.startswith(('docs.', 'react-native-google-cast.')) or 'github.io' in raw_path:
            continue
        for p in expand(raw_path):
            full = resolve(p, last_dir)
            if not full:
                unresolved.append((r['id'], p)); continue
            last_dir = os.path.dirname(full) + '/'
            nums = [int(x) for x in re.findall(r'\d+', lines.split(',')[0])][:1] if lines else []
            sym, n = symbol_at(full, nums[0]) if nums else (None, 0)
            refs.append(dict(path=full, lines=lines.strip(':').strip(), symbol=sym, file_lines=n))
    # de-dup by path, keep first
    seen, uniq = set(), []
    for x in refs:
        key = (x['path'], x['lines'])
        if key not in seen:
            seen.add(key); uniq.append(x)
    r['refs'] = uniq
json.dump(rows, open(out, 'w'), indent=1)
print('rows', len(rows), 'refs', sum(len(r['refs']) for r in rows))
print('beyond-eof', [(r['id'], x['path'], x['lines']) for r in rows for x in r['refs'] if x['symbol'] == 'BEYOND-EOF'])
print('unresolved', unresolved)
