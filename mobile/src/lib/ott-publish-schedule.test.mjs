import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublishSchedulePayload, DEFAULT_OTT_PUBLISH_FORM, validatePublishScheduleForm } from './ott-publish-schedule.ts';

const f = (patch) => ({ ...DEFAULT_OTT_PUBLISH_FORM, ...patch });

test('immediate needs nothing', () => {
  assert.equal(validatePublishScheduleForm(f({})), null);
  assert.deepEqual(buildPublishSchedulePayload(f({})), { mode: 'immediate' });
});

test('one-time: date + HH:MM required, hide must be later', () => {
  assert.match(validatePublishScheduleForm(f({ mode: 'once' })), /go-live date/);
  assert.match(validatePublishScheduleForm(f({ mode: 'once', publishDate: '2026-12-20', publishTime: '9:30' })), /HH:MM/);
  assert.match(
    validatePublishScheduleForm(f({ mode: 'once', publishDate: '2026-12-20', publishTime: '10:00', unpublishDate: '2026-12-20', unpublishTime: '09:00' })),
    /after go-live/,
  );
  const ok = f({ mode: 'once', publishDate: '2026-12-20', publishTime: '10:00', unpublishDate: '2026-12-21', unpublishTime: '18:00' });
  assert.equal(validatePublishScheduleForm(ok), null);
  const p = buildPublishSchedulePayload(ok);
  assert.equal(p.mode, 'once');
  assert.equal(p.publishAt, new Date('2026-12-20T10:00:00').toISOString());
  assert.equal(p.unpublishAt, new Date('2026-12-21T18:00:00').toISOString());
});

test('weekly: days and valid times, sorted days, IST', () => {
  assert.match(validatePublishScheduleForm(f({ mode: 'weekly' })), /at least one day/);
  assert.match(validatePublishScheduleForm(f({ mode: 'weekly', daysOfWeek: [1], startTime: '10:00', endTime: '10:00' })), /differ/);
  const p = buildPublishSchedulePayload(f({ mode: 'weekly', daysOfWeek: [5, 1, 3] }));
  assert.deepEqual(p.weekly.daysOfWeek, [1, 3, 5]);
  assert.equal(p.weekly.timezone, 'Asia/Kolkata');
  assert.equal(p.weekly.effectiveFrom, undefined);
});
