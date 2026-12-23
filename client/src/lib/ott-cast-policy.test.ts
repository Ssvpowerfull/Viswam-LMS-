import test from 'node:test';
import assert from 'node:assert/strict';
import { isOttCastingAllowed, resolveAllowCasting, shouldProtectOttScreen } from './ott-cast-policy.ts';

test('screen protection and casting can both be on', () => {
  assert.equal(shouldProtectOttScreen(true), true);
  assert.equal(isOttCastingAllowed(true, true), true);
  assert.equal(isOttCastingAllowed(true, false), true);
  assert.equal(isOttCastingAllowed(false, true), false);
  assert.equal(isOttCastingAllowed(false, false), false);
});

test('missing allowCasting keeps the previous protection-off casting rule', () => {
  assert.equal(resolveAllowCasting(undefined, true), false);
  assert.equal(resolveAllowCasting(undefined, false), true);
  assert.equal(resolveAllowCasting(true, true), true);
  assert.equal(resolveAllowCasting(false, false), false);
});
