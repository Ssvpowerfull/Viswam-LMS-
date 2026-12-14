import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { requiredSecret } from '../utils/requiredSecret.js';
import { superAdminBootstrapCredentials } from '../constants/superAdminConstants.js';

test('NEW-SEC-02: a missing secret is an error, never a built-in fallback', () => {
  const saved = process.env.QA_TEST_SECRET;
  delete process.env.QA_TEST_SECRET;
  assert.throws(() => requiredSecret('QA_TEST_SECRET'), /QA_TEST_SECRET is not set/);
  process.env.QA_TEST_SECRET = '  ';
  assert.throws(() => requiredSecret('QA_TEST_SECRET'), /not set/);
  process.env.QA_TEST_SECRET = 'abc';
  assert.equal(requiredSecret('QA_TEST_SECRET'), 'abc');
  if (saved === undefined) delete process.env.QA_TEST_SECRET;
  else process.env.QA_TEST_SECRET = saved;
});

test('NEW-SEC-03: no bootstrap super admin without SUPER_ADMIN_BOOTSTRAP_PASSWORD', () => {
  const saved = process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
  delete process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
  assert.deepEqual(superAdminBootstrapCredentials(), []);
  process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD = 'from-env-only';
  const [cred] = superAdminBootstrapCredentials();
  assert.equal(cred.password, 'from-env-only');
  assert.ok(cred.username);
  if (saved === undefined) delete process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD;
  else process.env.SUPER_ADMIN_BOOTSTRAP_PASSWORD = saved;
});

test('NEW-SEC-02/03: no built-in signing secret or super-admin password left in server code', () => {
  const backend = new URL('..', import.meta.url).pathname;
  const skip = new Set(['node_modules', 'tests', 'scripts', 'uploads', '.venv-omr', 'omr', 'public']);
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (!skip.has(name)) walk(p);
      } else if (/\.(js|mjs|ts)$/.test(name) && !/^test-|^fix-|^set-|^_preview/.test(name)) files.push(p);
    }
  };
  walk(backend);
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /your-secret-key|viswam-ai-studio-dev-key/, f);
  }
  assert.doesNotMatch(readFileSync(join(backend, 'constants/superAdminConstants.js'), 'utf8'), /password:\s*['"]/);
});
