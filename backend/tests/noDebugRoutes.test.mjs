import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// NEW-SEC-01: unauthenticated debug/test routes listed users, reset passwords and wrote videos/assessments.
test('the API registers no debug or test-only routes', () => {
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
  const found = src.match(/app\.(get|post|put|patch|delete|use)\(\s*['"`]\/api\/(debug\b[^'"`]*|test-[^'"`]*|emergency-[^'"`]*|super-simple-[^'"`]*|create-assessment)/g);
  assert.equal(found, null, String(found));
});
