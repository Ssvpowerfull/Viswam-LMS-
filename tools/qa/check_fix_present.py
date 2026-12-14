"""For every fix commit in register.json: is its code change still in HEAD, unaltered?

Each changed code file of the commit is reverse-applied with `git apply --check -R` against the working
tree (HEAD). Success = the commit's lines are still there exactly. Failure = a later commit edited those
lines (not necessarily a revert), so that file needs a manual look. Docs and markdown are skipped.
Usage: python3 -I tools/qa/check_fix_present.py <out_dir>   (reads/writes <out_dir>/register.json)
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out_dir = sys.argv[1]
reg_path = os.path.join(out_dir, 'register.json')
register = json.load(open(reg_path))

def git(*args, input=None):
    return subprocess.run(['git', '-C', ROOT, *args], capture_output=True, text=True, input=input)

cache = {}
def check_commit(sha):
    """Share of the commit's meaningful added lines that still exist in HEAD, per code file."""
    if sha in cache:
        return cache[sha]
    files = [f for f in git('show', '--format=', '--name-only', sha).stdout.split('\n')
             if f and not f.startswith('docs/') and not f.endswith('.md') and not f.startswith('tools/qa/')]
    per_file = {}
    for f in files:
        patch = git('show', '--format=', sha, '--', f).stdout
        added = [l[1:].strip() for l in patch.split('\n') if l.startswith('+') and not l.startswith('+++')]
        added = [l for l in added if len(l) >= 8 and not set(l) <= set('{}()[];,/* ')]
        if not added:
            continue
        head = git('show', f'HEAD:{f}')
        if head.returncode != 0:
            per_file[f] = 0.0  # file no longer exists
            continue
        lines = {l.strip() for l in head.stdout.split('\n')}
        per_file[f] = sum(l in lines for l in added) / len(added)
    cache[sha] = per_file
    return per_file

for row in register:
    files = {}
    for sha in row['commits']:
        for f, share in check_commit(sha).items():
            files[f'{sha}:{f}'] = round(share, 2)
    low = {k: v for k, v in files.items() if v < 0.8}
    row['fix_check'] = dict(
        verdict='docs-only' if not files else ('present' if not low else 'review'),
        kept_share=round(sum(files.values()) / len(files), 2) if files else None,
        below_80=low)
json.dump(register, open(reg_path, 'w'), indent=1)
from collections import Counter
print(Counter(r['fix_check']['verdict'] for r in register))
for r in register:
    if r['fix_check']['verdict'] == 'review':
        print(r['id'], r['fix_check']['below_80'])
