import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalProductCode, dedupeAssignmentsByCatalog } from '../utils/productCatalogMatch.js';
import { findAssignmentForClass } from '../services/productLicenseService.js';

test('a program code matches the code its school licence row is stored under (N-1)', () => {
  assert.equal(canonicalProductCode('ABACUS_LEVEL1'), 'ABACUS');
  assert.equal(canonicalProductCode('abacus'), 'ABACUS');
  assert.equal(canonicalProductCode(''), '');
  // versioned lines and unknown codes stay as they are
  assert.equal(canonicalProductCode('RISERS_1_0'), 'RISERS_1_0');
  assert.equal(canonicalProductCode('SOME_NEW_BOOK'), 'SOME_NEW_BOOK');
  // whatever the school row became, the raw code finds it
  for (const raw of ['ABACUS_LEVEL1', 'IIT_PRIME', 'RISERS_1_0', 'EEL']) {
    const [row] = dedupeAssignmentsByCatalog([{ productCode: raw, classLicenses: [] }]);
    assert.equal(canonicalProductCode(raw), row.productCode, raw);
  }
});

test('student licence lookup accepts the program code the forms send', () => {
  const [abacus] = dedupeAssignmentsByCatalog([{ productCode: 'ABACUS_LEVEL1', classLicenses: [{ classNumber: '1', maxStrength: 10 }] }]);
  assert.equal(abacus.productCode, 'ABACUS');
  assert.ok(findAssignmentForClass([abacus], 'ABACUS_LEVEL1', '1'));
  assert.ok(findAssignmentForClass([abacus], 'ABACUS', '1'));
  assert.equal(findAssignmentForClass([abacus], 'VEDIC_MATH', '1'), null);
});
