// Production QA: drive the real Windows-app renderer (Electron + preload, local-API mode) with Playwright,
// sign in as each QA role, open that role's main screens, save screenshots and every failed API call.
// Usage: node tools/qa/desktop_walkthrough.mjs <out_dir>   (env: QA_* logins; never printed)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron } = require(path.join(os.homedir(), '.claude/skills/gstack/node_modules/playwright'));
const out = path.resolve(process.argv[2]);
const shots = path.join(out, 'evidence/desktop');
fs.mkdirSync(shots, { recursive: true });
const desktop = path.resolve('viswam-desktop');

const app = await _electron.launch({
  executablePath: path.join(desktop, 'node_modules/electron/dist/electron'),
  args: ['.'],
  cwd: desktop,
  env: { ...process.env, VISWAM_API_URL: 'http://localhost:5000', VISWAM_USE_BUNDLED_WEB: '1', VISWAM_USE_LOCAL_API: '1' },
});
const page = await app.firstWindow();
await page.setViewportSize({ width: 1366, height: 768 });
await page.waitForLoadState('domcontentloaded');
const origin = new URL(page.url()).origin;

const log = { origin, steps: [], failedApi: [], consoleErrors: [] };
let current = '';
page.on('response', (r) => {
  if (r.url().includes('/api/') && r.status() >= 400) log.failedApi.push({ step: current, status: r.status(), url: r.url().replace(origin, '').split('?')[0] });
});
page.on('console', (m) => { if (m.type() === 'error') log.consoleErrors.push({ step: current, text: m.text().slice(0, 200) }); });

const settle = async () => { await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1500); };
async function shot(name, note) {
  current = name;
  await settle();
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(shots, file) });
  const text = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
  log.steps.push({ name, url: page.url().replace(origin, ''), file: `evidence/desktop/${file}`, note, visibleText: text });
}
async function signIn(username, password, role) {
  current = `${role}-signin`;
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(`${origin}/login`);
  await page.waitForSelector('#username', { timeout: 30000 });
  await page.fill('#username', username);
  await page.fill('#password', password);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !/\/(login|signin)?$/.test(new URL(u).pathname) || false, { timeout: 30000 }).catch(() => {});
}
async function visit(route, name, note) { current = name; await page.goto(origin + route); await shot(name, note); }
async function clickText(text, name, note) {
  current = name;
  const el = page.getByText(text, { exact: true }).first();
  if (await el.count()) { await el.click(); await shot(name, note); } else log.steps.push({ name, note: `menu item "${text}" not found` });
}

await shot('00-login', 'sign-in screen');
await signIn('sri_student5', process.env.QA_SRI_PEOPLE_PASSWORD, 'student');
await shot('student-01-home', 'student home after sign-in');
await visit('/learning-paths', 'student-02-my-programs', 'My Programs with program cover');
await visit('/edu-ott', 'student-03-ott', 'Viswam OTT list');

await signIn('sri_teacher5', process.env.QA_SRI_PEOPLE_PASSWORD, 'teacher');
await shot('teacher-01-home', 'teacher home');

await signIn(process.env.QA_SRI_ADMIN_ID, process.env.QA_SRI_ADMIN_PASSWORD, 'admin');
await shot('admin-01-home', 'school admin home');

await signIn(process.env.QA_SUPERADMIN_ID, process.env.QA_SUPERADMIN_PASSWORD, 'super-admin');
await shot('super-01-dashboard', 'super-admin dashboard');
for (const [label, name] of [['Usage', 'super-02-usage'], ['OTT', 'super-03-ott'], ['Paths', 'super-04-paths'], ['Dashboard', 'super-05-back-home'],
  ['OMR Assignments', 'super-06-omr'], ['Dashboard', 'super-07-back-home'], ['School Management', 'super-08-schools']]) {
  await clickText(label, name, `super-admin ${label}`);
}
// Platform Intelligence report (NEW-WIRE-02) lives on the analytics page; scroll it into view if present.
current = 'super-09-platform-intelligence';
await clickText('Usage', 'super-09-usage-again', 'super-admin Usage (for Platform Intelligence)');
const pi = page.getByText(/Platform intelligence/i).first();
if (await pi.count()) { await pi.scrollIntoViewIfNeeded(); await shot('super-10-platform-intelligence', 'Platform Intelligence section'); }
else log.steps.push({ name: 'super-10-platform-intelligence', note: 'no "Platform intelligence" text on the Usage screen' });

fs.writeFileSync(path.join(out, 'desktop-walkthrough.json'), JSON.stringify(log, null, 1));
await app.close();
console.log('steps', log.steps.length, '| failed API calls', log.failedApi.length, '| console errors', log.consoleErrors.length);
for (const f of log.failedApi) console.log('  API', f.status, f.url, '@', f.step);
for (const s of log.steps) console.log('  ', s.name, s.url || '', s.note && s.note.startsWith('menu') ? s.note : '');
