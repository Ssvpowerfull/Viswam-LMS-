// Production QA: call every GET route the phone and Windows apps use, as the matching role, against the
// local backend + QA database. Writes <out>/live-read-sweep.json. Logins come from env (never printed).
// Usage: node tools/qa/live_read_sweep.mjs <out_dir>   (env: QA_* from ~/viswam-lms/qa-logins.env)
import fs from 'node:fs';

const out = process.argv[2];
const base = process.env.QA_API || 'http://localhost:5000';
const map = JSON.parse(fs.readFileSync(`${out}/route-map.json`, 'utf8'));

async function login(username, password) {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
  const j = await r.json();
  if (!j.token) throw new Error(`login failed for a ${username.slice(0, 3)}… account`);
  return { token: j.token, user: j.user };
}
const roles = {
  'super-admin': await login(process.env.QA_SUPERADMIN_ID, process.env.QA_SUPERADMIN_PASSWORD),
  admin: await login(process.env.QA_SRI_ADMIN_ID, process.env.QA_SRI_ADMIN_PASSWORD),
  teacher: await login('sri_teacher5', process.env.QA_SRI_PEOPLE_PASSWORD),
  student: await login('sri_student5', process.env.QA_SRI_PEOPLE_PASSWORD),
};
const get = async (path, role) => {
  const r = await fetch(base + path, { headers: { Authorization: `Bearer ${roles[role].token}` } });
  const text = await r.text();
  return { status: r.status, text };
};
// Real ids for path parameters, read through the API itself.
const ids = { admin: roles.admin.user.id || roles.admin.user._id, student: roles.student.user.id || roles.student.user._id,
  teacher: roles.teacher.user.id || roles.teacher.user._id };
try {
  const c = JSON.parse((await get('/api/student/vishwam-edu-content?type=Video&channel=ott', 'student')).text).data || [];
  ids.content = c[0]?._id; ids.subject = c[0]?.subject?._id || c[0]?.subject;
} catch { /* ids stay unset; those routes get a placeholder id */ }
const DUMMY = '000000000000000000000000';
function fill(url) {
  // A template value glued to the end of a segment builds a query string (periods${q}): drop it.
  url = url.replace(/([^/])\$\{[^}]*\}/g, '$1');
  url = url.replace(/\$\{[^}]*(?:role|audience)[^}]*\}/gi, 'student');
  return url.replace(/\$\{([^}]*)\}/g, (_, expr) => {
    const e = expr.toLowerCase();
    if (/admin|school/.test(e)) return ids.admin;
    if (/student/.test(e)) return ids.student;
    if (/teacher/.test(e)) return ids.teacher;
    if (/content|video/.test(e) && ids.content) return ids.content;
    if (/subject/.test(e) && ids.subject) return ids.subject;
    return DUMMY;
  });
}
function roleFor(url) {
  if (url.startsWith('/api/super-admin')) return 'super-admin';
  if (url.startsWith('/api/admin')) return 'admin';
  if (url.startsWith('/api/teacher')) return 'teacher';
  return 'student';
}

const results = [];
const seen = new Set();
for (const app of ['phone', 'windows']) {
  for (const row of map[app].rows) {
    // Most specific routes first (fewest :params): '/upload-csv' beats '/:id'.
    const params = (r) => (r.match(/:\w+/g) || []).length;
    const best = Math.min(...row.routes.map(params));
    const getRoute = row.routes.filter((r) => params(r) === best).find((r) => r.startsWith('GET '));
    if (!getRoute) {
      results.push({ app, url: row.url, kind: row.routes.length ? 'write-only route (not executed)' : 'no route', routes: row.routes });
      continue;
    }
    if (/\$\{[^}]*\}$/.test(row.url) && row.url.split('/').length <= 3) continue; // a bare base prefix
    const path = fill(row.url);
    const role = roleFor(path);
    const key = `${role} ${path}`;
    if (seen.has(key)) { results.push({ app, url: row.url, kind: 'same as other app' }); continue; }
    seen.add(key);
    const r = await get(path, role);
    const missing = /Cannot GET/.test(r.text);
    let message = '';
    try { message = JSON.parse(r.text).message || ''; } catch { message = r.text.slice(0, 80); }
    results.push({ app, url: row.url, role, status: r.status,
      kind: missing ? 'ROUTE MISSING' : r.status >= 500 ? 'SERVER ERROR' : r.status < 400 ? 'ok' : 'handled 4xx',
      message: r.status >= 400 ? String(message).slice(0, 140) : '' });
  }
}
fs.writeFileSync(`${out}/live-read-sweep.json`, JSON.stringify(results, null, 1));
const tally = {};
for (const r of results) tally[r.kind] = (tally[r.kind] || 0) + 1;
console.log(tally);
for (const r of results.filter((x) => ['ROUTE MISSING', 'SERVER ERROR', 'handled 4xx'].includes(x.kind))) {
  console.log(r.kind.padEnd(13), r.status, r.role.padEnd(11), r.url, '|', r.message);
}
