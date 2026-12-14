import test from 'node:test';
import assert from 'node:assert/strict';
import { boardsForStudentPrograms } from '../utils/studentAssignedContent.js';

const stored = ['MATH_WORKBOOK_G6', 'SCIENCE_TEXTBOOK_G7', 'ABACUS_LEVEL1', '', null];

test("a student's video boards come from their own programs, not the school's first one (N-2)", () => {
  assert.deepEqual(boardsForStudentPrograms(stored, [{ productCode: 'SCIENCE_TEXTBOOK_G7' }]), ['SCIENCE_TEXTBOOK_G7']);
  assert.deepEqual(boardsForStudentPrograms(stored, [{ productCode: 'MATH_WORKBOOK_G6' }]), ['MATH_WORKBOOK_G6']);
  // licence stored as ABACUS still finds content saved under the program code
  assert.deepEqual(boardsForStudentPrograms(stored, [{ productCode: 'ABACUS' }]), ['ABACUS_LEVEL1']);
  assert.deepEqual(boardsForStudentPrograms(stored, []), []);
});
