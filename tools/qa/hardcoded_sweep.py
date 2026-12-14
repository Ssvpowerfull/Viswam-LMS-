"""Search the shipped code for hardcoded values (production QA, section 4).

Scans backend, client, mobile and viswam-desktop source (no node_modules, builds, tests or docs) for the
patterns below and writes <out>/hardcoded-hits.json. Secret-looking values are redacted in the output.
Classification (defect / intentional / fixture / local default) is done by hand in the report.
Usage: python3 -I tools/qa/hardcoded_sweep.py <out_dir>
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out_dir = sys.argv[1]
SCAN = ['backend', 'client/src', 'client/tv', 'client/vercel.json', 'client/vite.tv.config.ts', 'client/vite.config.ts',
        'mobile/src', 'mobile/app', 'mobile/app.config.ts', 'mobile/eas.json', 'viswam-desktop/electron',
        'viswam-desktop/config.default.json', 'viswam-desktop/package.json', 'viswam-desktop/scripts']
SKIP_DIR = {'node_modules', 'dist', 'www', 'build', 'android', 'ios', '.venv', '.venv-omr', '__pycache__', 'tests',
            '_test_fixtures', 'uploads', 'public', 'release', 'web-dist', '.expo'}
EXT = {'.js', '.cjs', '.mjs', '.ts', '.tsx', '.jsx', '.json', '.py', '.html'}

PATTERNS = {
    'raw IP / production host': r'\b(?:68\.183\.90\.4|206\.189\.179\.75|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}:\d{2,5})\b',
    'plain http endpoint': r'["\'`]http://(?!localhost|127\.0\.0\.1|0\.0\.0\.0|10\.|192\.168\.|\[::1\]|schemas\.|www\.w3\.org)[^"\'`\s]+',
    'placeholder domain': r'your-domain\.com|example\.(?:com|org)',
    'installer / download link': r'\.(?:exe|msi|apk|aab)\b["\'`]|/downloads/',
    'fixed user / role / school id': r'\b(?:MOCK_|DEMO_|FAKE_)[A-Z_]+|["\']user-\d+["\']|["\'][0-9a-f]{24}["\']',
    'demo person / data': r'\b(?:John Doe|Jane Doe|Sarah (?:Wilson|Johnson)|Lorem ipsum|dummy (?:user|data)|sample (?:student|teacher))\b',
    'default password / secret literal': r'(?i)(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["\'][^"\']{4,}["\']',
    'secret env fallback': r'process\.env\.[A-Z_]*(?:SECRET|KEY|PASSWORD|TOKEN)[A-Z_]*\s*(?:\|\||\?\?)\s*["\']',
    'fixed subject / board': r'(?<![\w-])["\'](?:CBSE|ICSE|Mathematics|Physics|Chemistry)["\']\s*(?:\)|;|,|\||\?\?|:)',
    'fake metric / guessed number': r'Math\.random\(\)\s*\*|["\'](?:100% |98%|99%|4\.[5-9] ?★)',
    'missing data shown as zero': r'(?:\?\?|\|\|)\s*0\s*\}?\s*(?:%|<|\)\s*\+\s*["\']%)',
}
SECRETISH = re.compile(r'(["\'])([^"\']{4,})\1')

hits = []
for top in SCAN:
    base = os.path.join(ROOT, top)
    paths = [base] if os.path.isfile(base) else []
    for dirpath, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in SKIP_DIR]
        paths += [os.path.join(dirpath, f) for f in files if os.path.splitext(f)[1] in EXT
                  and not re.search(r'\.(test|spec)\.', f) and not f.endswith('.d.ts')]
    for p in paths:
        try:
            lines = open(p, encoding='utf-8', errors='replace').read().split('\n')
        except OSError:
            continue
        rel = os.path.relpath(p, ROOT)
        for n, line in enumerate(lines, 1):
            if len(line) > 400:
                continue
            for cat, pat in PATTERNS.items():
                if re.search(pat, line):
                    snippet = line.strip()[:180]
                    if 'secret' in cat or 'password' in cat:
                        snippet = SECRETISH.sub(lambda m: m.group(1) + '‹redacted›' + m.group(1), snippet)
                    hits.append(dict(category=cat, file=rel, line=n, snippet=snippet))

json.dump(hits, open(os.path.join(out_dir, 'hardcoded-hits.json'), 'w'), indent=1)
from collections import Counter
print(len(hits), 'hits'); print(Counter(h['category'] for h in hits))
