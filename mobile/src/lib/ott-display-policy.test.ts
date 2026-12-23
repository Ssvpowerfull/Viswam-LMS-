import test from 'node:test';
import assert from 'node:assert/strict';
import { isOttCastingAllowed, shouldProtectOttScreen } from './ott-display-policy.ts';

test('FLAG_SECURE follows screen protection even when casting is allowed', () => {
  assert.equal(shouldProtectOttScreen(true, true), true);
  assert.equal(shouldProtectOttScreen(true, false), true);
  assert.equal(shouldProtectOttScreen(false, true), false);
});

test('casting is allowed independently of screen protection', () => {
  assert.equal(isOttCastingAllowed(true, true), true);
  assert.equal(isOttCastingAllowed(true, false), true);
  assert.equal(isOttCastingAllowed(false, true), false);
  assert.equal(isOttCastingAllowed(false, false), false);
});
