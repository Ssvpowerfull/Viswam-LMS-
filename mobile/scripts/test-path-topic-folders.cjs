const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('../../client/node_modules/typescript');

function load(name, dependencies) {
  const filename = path.resolve(__dirname, `../src/lib/${name}.ts`);
  const mod = new Module(filename, module);
  mod.require = (id) => {
    const key = id.split('/').pop();
    if (key in dependencies) return dependencies[key];
    throw new Error(`Unexpected runtime dependency: ${id}`);
  };
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
  return mod.exports;
}

function setup() {
  const disk = new Map();
  const cache = load('path-topic-folders-cache', {
    'screen-cache': {
      readScreenCache: async (key) => disk.get(key) ?? null,
      writeScreenCache: async (key, rows) => { disk.set(key, rows); },
      clearScreenCache: async (key) => { disk.delete(key); },
    },
  });
  let request = async () => ({ ok: true, data: { success: true, data: [] } });
  let calls = 0;
  const api = load('path-topic-folders', {
    api: {
      apiFetch: async () => { calls++; return request(); },
      unwrapApiRows: (payload) => payload.data,
    },
    'path-folder-id': { normalizePathTopicFolderId: (id) => String(id || '') },
    'path-topic-folders-cache': cache,
  });
  return { cache, api, disk, setRequest: (fn) => { request = fn; }, calls: () => calls };
}

const folder = (id) => ({ _id: id, name: 'Level 1', productCode: 'SPELLING_BEE', parentFolderId: null });
const success = (rows) => ({ ok: true, data: { success: true, data: rows } });

test('a persisted stale tree refreshes before resolving, and concurrent loads share one request', async () => {
  const { cache, api, setRequest, calls } = setup();
  cache.persistLicensedPathTopicFolders('student', [folder('old')]);
  let finish;
  setRequest(() => new Promise((resolve) => { finish = resolve; }));
  let settled = false;
  const first = api.loadLicensedPathTopicFolders('student').then((rows) => { settled = true; return rows; });
  const second = api.loadLicensedPathTopicFolders('student');
  await new Promise(setImmediate);
  assert.equal(settled, false, 'the screen must receive the new folders, not the stale snapshot');
  assert.equal(calls(), 1);
  finish(success([folder('new')]));
  assert.deepEqual(await first, [folder('new')]);
  assert.deepEqual(await second, [folder('new')]);
  assert.deepEqual(await api.loadLicensedPathTopicFolders('student'), [folder('new')]);
  assert.equal(calls(), 1, 'fresh trees are cached');
});

test('failed folder requests reject without replacing the cache and can be retried', async () => {
  const { cache, api, setRequest, calls } = setup();
  cache.persistLicensedPathTopicFolders('student', [folder('old')]);
  for (const result of [{ ok: false, data: null }, { ok: true, data: { success: false } }]) {
    setRequest(async () => result);
    await assert.rejects(api.loadLicensedPathTopicFolders('student'), /Unable to load program folders/);
    assert.deepEqual(cache.peekLicensedPathTopicFolders('student'), [folder('old')]);
  }
  setRequest(async () => success([folder('new')]));
  assert.deepEqual(await api.loadLicensedPathTopicFolders('student'), [folder('new')]);
  assert.equal(calls(), 3);
});

test('an authoritative empty result clears old folders in memory and persisted storage', async () => {
  const { cache, api, disk, calls } = setup();
  cache.persistLicensedPathTopicFolders('student', [folder('old')]);
  assert.deepEqual(await api.loadLicensedPathTopicFolders('student', { refresh: true }), []);
  assert.deepEqual(cache.peekLicensedPathTopicFolders('student'), []);
  assert.deepEqual(disk.get('path-topic-folders:student'), []);
  assert.deepEqual(await api.loadLicensedPathTopicFolders('student'), []);
  assert.equal(calls(), 1);
});
