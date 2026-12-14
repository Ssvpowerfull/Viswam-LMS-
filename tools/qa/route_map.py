"""Do the phone and Windows apps call backend routes that exist? (production QA)

Backend: follows app.use(prefix, router) in backend/index.js and router.use(prefix, subRouter) in router
files to list every METHOD + path. Apps: collects '/api/...' strings and template literals from mobile/
(phone) and client/src (the Windows app bundles the client). '${...}' becomes a wildcard segment.
Writes <out>/route-map.json. Usage: python3 -I tools/qa/route_map.py <out_dir>
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BACK = os.path.join(ROOT, 'backend')
out_dir = sys.argv[1]
METHODS = ('get', 'post', 'put', 'patch', 'delete', 'all')

def imports(path):
    """name -> (file, exported name); default imports map to 'default'."""
    src = open(path, encoding='utf-8').read()
    m = {}
    def target(rel):
        t = os.path.normpath(os.path.join(os.path.dirname(path), rel))
        return t if t.endswith('.js') else t + '.js'
    for default, named, rel in re.findall(
            r"import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s+['\"](\.[^'\"]+)['\"]", src):
        if default:
            m[default] = (target(rel), 'default')
        for part in named.split(','):
            bits = [b.strip() for b in part.split(' as ')]
            if bits[0]:
                m[bits[-1]] = (target(rel), bits[0])
    for name, rel in re.findall(r"const\s+(\w+)\s*=\s*\(?await import\(['\"](\.[^'\"]+)['\"]\)\)?\.default", src):
        m[name] = (target(rel), 'default')
    return src, m

def local_name(path, export):
    if export != 'default':
        return export
    src = open(path, encoding='utf-8').read() if os.path.exists(path) else ''
    m = re.search(r'export default (\w+)', src)
    return m.group(1) if m else 'router'

def path_list(arg):
    arg = arg.strip()
    if arg.startswith('['):
        return re.findall(r"['\"`]([^'\"`]+)['\"`]", arg.split(']')[0])
    m = re.match(r"['\"`]([^'\"`]*)['\"`]", arg)
    return [m.group(1)] if m else []

routes, seen = [], set()
def scan(path, prefix, obj):
    key = (path, prefix, obj)
    if key in seen or not os.path.exists(path):
        return
    seen.add(key)
    src, imp = imports(path)
    for meth, arg in re.findall(rf"\b{obj}\.({'|'.join(METHODS)})\(\s*((?:\[[^\]]*\])|['\"`][^'\"`]*['\"`])", src):
        for p in path_list(arg):
            routes.append(dict(method=meth.upper(), path=(prefix + p).replace('//', '/'), file=os.path.relpath(path, ROOT)))
    for arg, rest in re.findall(rf"\b{obj}\.use\(\s*((?:\[[^\]]*\])|['\"`][^'\"`]*['\"`])\s*,([^;]*?)\);", src):
        for var in re.findall(r'\b(\w+)\b', rest):
            if var in imp:
                f, exp = imp[var]
                for p in path_list(arg):
                    scan(f, (prefix + p).rstrip('/'), local_name(f, exp))
    # routers mounted at the root of this object without a path: obj.use(router)
    for var in re.findall(rf"\b{obj}\.use\(\s*(\w+)\s*\)", src):
        if var in imp:
            f, exp = imp[var]
            scan(f, prefix, local_name(f, exp))

scan(os.path.join(BACK, 'index.js'), '', 'app')

def route_regex(p):
    p = p.rstrip('/') or '/'
    rx = re.sub(r':\w+\??', '[^/]+', re.escape(p).replace('\\:', ':').replace('\\*', '.*'))
    return re.compile('^' + rx + '/?$')
compiled = [(r, route_regex(r['path'])) for r in routes]

CALL = re.compile(r"""(['"`])(/api/[^'"`\s]*?)\1""")
def collect(dirs, exts=('.ts', '.tsx', '.js', '.jsx')):
    calls = {}
    for d in dirs:
        for dp, dn, fn in os.walk(os.path.join(ROOT, d)):
            dn[:] = [x for x in dn if x not in ('node_modules', 'android', 'ios', 'dist', 'www', '.expo')]
            for f in fn:
                if not f.endswith(exts) or re.search(r'\.(test|spec)\.', f):
                    continue
                p = os.path.join(dp, f)
                for n, line in enumerate(open(p, encoding='utf-8', errors='replace'), 1):
                    for q, raw in CALL.findall(line):
                        url = raw.split('?')[0]
                        calls.setdefault(url, []).append(f'{os.path.relpath(p, ROOT)}:{n}')
    return calls

def matches(url):
    probe = re.sub(r'\$\{[^}]*\}', '__P__', url).rstrip('/')
    if probe.endswith('__P__') and probe.count('/') <= 2:
        return ['(dynamic)']
    segs = probe.split('/')
    hits = []
    for r, rx in compiled:
        rsegs = r['path'].rstrip('/').split('/')
        if len(rsegs) != len(segs) and not r['path'].endswith('*'):
            continue
        ok = True
        for a, b in zip(segs, rsegs):
            if '__P__' in a or b.startswith(':') or b == '*':
                continue
            if a != b:
                ok = False
                break
        if ok:
            hits.append(f"{r['method']} {r['path']}")
    return hits

report = {}
for app, dirs in (('phone', ['mobile/src', 'mobile/app']), ('windows', ['client/src', 'viswam-desktop/electron'])):
    calls = collect(dirs)
    rows = [dict(url=u, used_at=locs[:3], uses=len(locs), routes=matches(u)) for u, locs in sorted(calls.items())]
    report[app] = dict(calls=len(rows), unmatched=[r for r in rows if not r['routes']], rows=rows)
report['backend_routes'] = len(routes)
json.dump(report, open(os.path.join(out_dir, 'route-map.json'), 'w'), indent=1)
print('backend routes found:', len(routes))
for app in ('phone', 'windows'):
    print(f"{app}: {report[app]['calls']} distinct API calls, {len(report[app]['unmatched'])} with no backend route")
    for r in report[app]['unmatched']:
        print('   ', r['url'], '<-', r['used_at'][0])
