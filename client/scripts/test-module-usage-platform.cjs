const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const XLSX = require('xlsx');

function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', relative);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod.require = (name) => name in mocks ? mocks[name] : module.require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return mod.exports;
}

async function main() {
  const registry = load('lib/module-registry.ts');
  const report = load('lib/super-admin/module-usage.ts', { '@/lib/api-config': {} });
  const exports = load('lib/super-admin/module-usage-report-export.ts');
  const row = { moduleId: 'abacus-digital', moduleName: 'Abacus Digital Practice', totalActiveSeconds: 100, totalActiveMinutes: 2, formattedDuration: '1m 40s', sessionCount: 2, activeUsers: 1, percentageOfTrackedTime: 100, platformSeconds: { mobile: 30, desktop: 40, web: 10, unknown: 20 } };
  const summary = { from: '2026-09-18', to: '2026-09-18', timezone: 'Asia/Kolkata', totalActiveSeconds: 100, formattedDuration: '1m 40s', modules: [row], activeUsers: 1, avgFormattedDurationPerActiveUser: '1m 40s', mostUsedModule: row };
  const csv = exports.buildModuleUsageCsv(summary);
  assert.ok(csv.includes('Mobile seconds,Desktop seconds,Web seconds,Unspecified seconds'));
  assert.ok(csv.includes(',30,40,10,20\n'));
  const workbook = exports.buildModuleUsageWorkbook(summary);
  const cells = XLSX.utils.sheet_to_json(workbook.Sheets.Modules, { header: 1 });
  assert.deepEqual(cells[1].slice(-4), [30, 40, 10, 20]);
  assert.equal(workbook.Sheets.Modules['!autofilter'].ref, 'A1:K2');
  assert.ok(report.modulePlatformDurations(row).includes('Desktop 40s'));
  assert.ok(report.modulePlatformDurations({ totalActiveSeconds: 100 }).includes('Unspecified 1m'));
  for (const route of ['/abacus/student/practice', '/teacher/abacus/practice/digital', '/abacus/teacher/assessment']) assert.equal(registry.resolveModuleForPath(route).id, 'abacus-digital');
  let desktop = false;
  let body;
  global.localStorage = { getItem: () => 'test-token' };
  global.fetch = async (_url, options) => { body = JSON.parse(options.body); return { ok: true, json: async () => ({ success: true, data: {} }) }; };
  const api = load('lib/module-usage-api.ts', {
    '@/lib/api-config': { API_BASE_URL: 'http://test' },
    '@/lib/module-registry': registry,
    '@/lib/is-desktop-app': { isDesktopApp: () => desktop },
  });
  for (desktop of [false, true]) {
    await api.startModuleUsage({ moduleId: 'abacus', clientId: 'c', tabId: 't', idempotencyKey: 'i' });
    assert.equal(body.clientPlatform, desktop ? 'desktop' : 'web');
  }
  console.log('Desktop/web platform tagging, Abacus routes, report display, CSV and Excel checks passed.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
