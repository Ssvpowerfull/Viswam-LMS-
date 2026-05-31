import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(import.meta.dirname, '..');

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'uploads', 'assets'].includes(ent.name)) continue;
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, exts, out);
    else if (exts.some((x) => ent.name.endsWith(x))) out.push(p);
  }
  return out;
}

function toRel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

const fileSet = new Set();
const files = [];
for (const [root, exts] of [
  [path.join(ROOT, 'client/src'), ['.ts', '.tsx']],
  [path.join(ROOT, 'backend'), ['.js', '.mjs']],
]) {
  for (const f of walk(root, exts)) {
    const rel = toRel(f);
    files.push(rel);
    fileSet.add(rel);
  }
}

const entries = new Set([
  'client/src/main.tsx',
  'client/src/App.tsx',
  'backend/index.js',
  'backend/server.js',
]);

const importRe =
  /import\s+(?:[^'";]+?from\s+)?['"]([^'"]+)['"]|import\(['"]([^'"]+)['"]\)|require\(['"]([^'"]+)['"]\)/g;

function resolveImport(fromRel, spec) {
  if (!spec || spec.startsWith('http') || spec.startsWith('node:')) return null;
  if (spec.startsWith('@') && !spec.startsWith('@/')) return null;

  let s = spec;
  if (s.startsWith('@/')) s = `client/src/${s.slice(2)}`;

  const bases = [];
  if (s.startsWith('client/') || s.startsWith('backend/')) bases.push(s);
  else bases.push(path.join(path.dirname(fromRel), s).split(path.sep).join('/'));

  for (const base of bases) {
    const normalized = base.replace(/\\/g, '/');
    for (const ext of ['', '.ts', '.tsx', '.js', '/index.ts', '/index.tsx', '/index.js']) {
      const cand = normalized + ext;
      if (fileSet.has(cand)) return cand;
    }
  }
  return null;
}

const reachable = new Set([...entries].filter((e) => fileSet.has(e)));
const queue = [...reachable];
const contentCache = new Map(files.map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]));

while (queue.length) {
  const f = queue.pop();
  const txt = contentCache.get(f) || '';
  importRe.lastIndex = 0;
  let m;
  while ((m = importRe.exec(txt))) {
    const spec = m[1] || m[2] || m[3];
    const r = resolveImport(f, spec);
    if (r && !reachable.has(r)) {
      reachable.add(r);
      queue.push(r);
    }
  }
}

const unused = files.filter(
  (f) =>
    !reachable.has(f) &&
    !f.endsWith('.d.ts') &&
    !f.includes('.test.') &&
    !f.startsWith('backend/scripts/') &&
    !f.match(/^backend\/(test-|check-|fix-|create-|assign-|show-|set-|rebuild-|start-|purge-)/),
);

console.log(JSON.stringify({ total: files.length, reachable: reachable.size, unused }, null, 2));
