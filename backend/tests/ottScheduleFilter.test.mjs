import test from 'node:test';
import assert from 'node:assert/strict';
import { filterOttByPublishSchedule } from '../utils/ottPublishSchedule.js';

const now = new Date('2026-12-15T06:00:00Z');
test('student list hides OTT scheduled for later, keeps live and non-OTT rows', () => {
  const rows = [
    { title: 'live', contentChannel: 'ott', publishSchedule: { mode: 'immediate' } },
    { title: 'no schedule', contentChannel: 'ott' },
    { title: 'later', contentChannel: 'ott', publishSchedule: { mode: 'once', publishAt: '2026-12-31T04:30:00Z' } },
    { title: 'ended', contentChannel: 'ott', publishSchedule: { mode: 'once', publishAt: '2026-12-01T00:00:00Z', unpublishAt: '2026-12-10T00:00:00Z' } },
    { title: 'path pdf', contentChannel: 'learning_path', publishSchedule: { mode: 'once', publishAt: '2027-01-01T00:00:00Z' } },
  ];
  assert.deepEqual(filterOttByPublishSchedule(rows, now).map((r) => r.title), ['live', 'no schedule', 'path pdf']);
});
