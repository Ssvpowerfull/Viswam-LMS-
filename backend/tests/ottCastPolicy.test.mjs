import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAllowCasting,
  isCastingAllowed,
  isScreenProtectionEnabled,
  assertCastingAllowed,
} from '../services/ottCastPolicy.js';
import { mergeOttRestrictions } from '../services/ottRestrictionService.js';

test('missing allowCasting keeps previous effective casting from screen protection', () => {
  assert.equal(resolveAllowCasting({ screenProtection: true }), false);
  assert.equal(resolveAllowCasting({}), false);
  assert.equal(resolveAllowCasting({ screenProtection: false }), true);
});

test('explicit allowCasting is independent of screen protection', () => {
  assert.equal(resolveAllowCasting({ screenProtection: true, allowCasting: true }), true);
  assert.equal(resolveAllowCasting({ screenProtection: false, allowCasting: false }), false);
  assert.equal(isCastingAllowed({ allowCastingEnabled: true }), true);
  assert.equal(isCastingAllowed({ allowCastingEnabled: false }), false);
  assert.equal(isCastingAllowed({}), false);
});

test('screen protection stays on unless explicitly disabled', () => {
  assert.equal(isScreenProtectionEnabled({}), true);
  assert.equal(isScreenProtectionEnabled({ screenProtection: false }), false);
});

test('merged school restrictions expose independent casting permission', () => {
  const legacyProtected = mergeOttRestrictions({ ottRestrictions: { features: { screenProtection: true } } });
  assert.equal(legacyProtected.screenProtectionEnabled, true);
  assert.equal(legacyProtected.allowCastingEnabled, false);
  const legacyOpen = mergeOttRestrictions({ ottRestrictions: { features: { screenProtection: false } } });
  assert.equal(legacyOpen.allowCastingEnabled, true);
  const both = mergeOttRestrictions({
    ottRestrictions: { features: { screenProtection: true, allowCasting: true } },
  });
  assert.equal(both.screenProtectionEnabled, true);
  assert.equal(both.allowCastingEnabled, true);
  assert.throws(() => assertCastingAllowed(legacyProtected), (err) => err.code === 'CASTING_DISABLED');
  assert.equal(assertCastingAllowed(both), true);
});
