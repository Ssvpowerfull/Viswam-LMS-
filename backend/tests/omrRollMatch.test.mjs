import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRosterStudent, rosterRollKey, rosterStudentKey } from '../services/omrRoster.js';

test('digit rolls match with or without leading zeros (children bubble 8, 08 or 008)', () => {
  for (const roll of ['8', '08', '008', '0000000008']) assert.equal(rosterRollKey(roll), '8');
  assert.equal(rosterRollKey('000'), '0');
  assert.equal(rosterRollKey(' a12 '), 'A12');
  assert.equal(rosterStudentKey('Class 8', '008', 'a'), rosterStudentKey('8', '8', 'A'));
});

test('roster match uses the roll key but never merges different numbers', () => {
  const students = [
    { rollNumber: '008', classNumber: '8', studentName: 'Eight' },
    { rollNumber: '80', classNumber: '8', studentName: 'Eighty' },
  ];
  assert.equal(matchRosterStudent(students, '8', '8')?.studentName, 'Eight');
  assert.equal(matchRosterStudent(students, '0000000008', '8')?.studentName, 'Eight');
  assert.equal(matchRosterStudent(students, '080', '8')?.studentName, 'Eighty');
  assert.equal(matchRosterStudent(students, '800', '8'), null);
});
