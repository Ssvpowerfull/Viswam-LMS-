import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildQuestionsFromKey, missingAnswerKeyNumbers } from '../services/omrService.js';

test('NEW-OMR-02: a partial answer key is not padded with invented answers', () => {
  const qs = buildQuestionsFromKey([{ number: 1, correctAnswers: ['B'], marks: 1, negativeMarks: 0 },
    { number: 3, correctAnswers: ['D'], marks: 1, negativeMarks: 0 }], 4);
  assert.deepEqual(qs.map((q) => [q.number, q.correctAnswers]), [[1, ['B']], [3, ['D']]]);
  assert.deepEqual(missingAnswerKeyNumbers(qs, 4), [2, 4]);
  assert.deepEqual(missingAnswerKeyNumbers(qs, 3), [2]);
  assert.deepEqual(missingAnswerKeyNumbers([], 2), [1, 2]);
  assert.deepEqual(missingAnswerKeyNumbers([{ number: 1, correctAnswers: ['A', 'C'] }], 1), []);
});

test('NEW-OMR-02: no server or client code fills a missing answer key with A', () => {
  for (const rel of ['backend/controllers/omrController.js', 'backend/services/omrService.js',
    'client/src/components/super-admin/omr-assessment-management.tsx',
    'mobile/src/components/super-admin/SuperAdminOmrManager.tsx']) {
    const text = readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /correctAnswers:\s*\['A'\]/, rel);
  }
});
