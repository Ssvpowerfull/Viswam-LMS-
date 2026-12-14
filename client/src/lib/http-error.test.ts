import test from 'node:test';
import assert from 'node:assert/strict';
import { loadErrorParts } from './http-error.ts';

const NET = 'Check your connection and try again.';
const SERVER = 'Something went wrong on our side. Please try again in a few minutes.';

test('load-error card: no internet vs server failure, never an HTTP code', () => {
  assert.deepEqual(loadErrorParts('Could not load teachers. Check your connection and try again.'), { title: "Couldn't load teachers", hint: NET });
  assert.deepEqual(loadErrorParts('Could not load schools (HTTP 500).'), { title: "Couldn't load schools", hint: SERVER });
  assert.deepEqual(loadErrorParts('Could not load schools.'), { title: "Couldn't load schools", hint: SERVER });
  assert.deepEqual(loadErrorParts('Access denied'), { title: "Couldn't load this", hint: 'Access denied.' });
});

test('load-error card: joined errors keep only the first as the title', () => {
  assert.deepEqual(loadErrorParts('Could not load videos and schools. Could not load the Abacus catalog, so Abacus folders are missing below.'), {
    title: "Couldn't load videos and schools",
    hint: 'Could not load the Abacus catalog, so Abacus folders are missing below. Something went wrong on our side. Please try again in a few minutes.',
  });
});

test('load-error card: server detail after a colon goes under the title', () => {
  assert.deepEqual(loadErrorParts('Could not load the content catalog: Simulated server error'), {
    title: "Couldn't load the content catalog",
    hint: 'Simulated server error. Something went wrong on our side. Please try again in a few minutes.',
  });
});
