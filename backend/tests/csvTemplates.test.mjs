import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPublishedSamplePassword } from '../utils/samplePasswords.js';

const root = new URL('../../', import.meta.url);
const templateSources = [
  'backend/services/schoolCsvImport.js',
  'backend/services/studentCsvImport.js',
  'backend/services/teacherCsvImport.js',
  'client/src/lib/school-csv.ts',
  'client/src/lib/student-csv.ts',
  'client/src/lib/teacher-csv.ts',
  'mobile/src/lib/super-admin/school-csv.ts',
  'mobile/src/lib/student-csv.ts',
  'mobile/src/lib/teacher-csv.ts',
  'client/public/schools-template.csv',
  'backend/controllers/timetableController.js',
];

test('HUI-014: no shipped template carries a sample row or password', () => {
  for (const rel of templateSources) {
    const text = readFileSync(new URL(rel, root), 'utf8');
    assert.doesNotMatch(text, /Secret@123|MyPass123|TeacherPass1|_EXAMPLE_ROW|John Doe|John Smith|Jane Doe/, rel);
  }
  assert.equal(readFileSync(new URL('client/public/schools-template.csv', root), 'utf8').trim().split('\n').length, 1);
});

test('HUI-014: importers refuse the passwords printed in old templates', () => {
  for (const pw of ['Secret@123', 'MyPass123', 'TeacherPass1', ' mypass123 ', 'TEACHERPASS1']) {
    assert.equal(isPublishedSamplePassword(pw), true, pw);
  }
  for (const pw of ['Secret@1234', 'a-real-pass', '', undefined]) {
    assert.equal(isPublishedSamplePassword(pw), false, String(pw));
  }
});

test('HUI-067: exam-question templates are header-only and the old sample questions are refused', async () => {
  const { readFileSync } = await import('node:fs');
  const { isPublishedSampleQuestion } = await import('../utils/sampleExamQuestions.js');
  for (const f of ['../client/src/lib/exam-questions-csv.ts', '../mobile/src/lib/exam-questions-csv.ts']) {
    const src = readFileSync(new URL(f, new URL('..', import.meta.url)), 'utf8');
    assert.ok(!/What is 2 \+ 2|What is 15 \+ 27|See the diagram/.test(src), `${f} still ships sample questions`);
  }
  assert.equal(isPublishedSampleQuestion('  What is  2 + 2? '), true);
  assert.equal(isPublishedSampleQuestion('See the diagram and choose the correct option'), true);
  assert.equal(isPublishedSampleQuestion('What is 3 + 3?'), false);
});
