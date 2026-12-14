import test from 'node:test';
import assert from 'node:assert/strict';
import { validateOttQuotaLimits, validateStudentDownloadQuotas } from '../services/ottDownloadService.js';

test('accepts positive school GB and a zero per-student default', () => {
  assert.equal(validateOttQuotaLimits({ schoolMonthlyDownloadGB: 25, defaultStudentMonthlyDownloadGB: 0 }), null);
  assert.equal(validateOttQuotaLimits({}), null);
  assert.equal(validateOttQuotaLimits(undefined), null);
});

test('rejects zero, negative and non-numeric school GB (HUI-008)', () => {
  assert.match(validateOttQuotaLimits({ schoolMonthlyDownloadGB: 0 }), /greater than 0/);
  assert.match(validateOttQuotaLimits({ schoolMonthlyDownloadGB: -5 }), /greater than 0/);
  assert.match(validateOttQuotaLimits({ monthlyBandwidthGB: 'abc' }), /greater than 0/);
});

test('rejects a negative per-student default', () => {
  assert.match(validateOttQuotaLimits({ defaultStudentMonthlyDownloadGB: -1 }), /0 or more/);
});

test('quota reset day must be a whole number from 1 to 28', () => {
  assert.equal(validateOttQuotaLimits({ quotaResetDayOfMonth: 1 }), null);
  assert.equal(validateOttQuotaLimits({ quotaResetDayOfMonth: 28 }), null);
  for (const bad of [0, 29, 31, -3, 2.5, 'abc']) assert.match(validateOttQuotaLimits({ quotaResetDayOfMonth: bad }), /1 to 28/, String(bad));
});

test('per-student quotas: positive GB, a userId, one row per user', () => {
  assert.equal(validateStudentDownloadQuotas(undefined), null);
  assert.equal(validateStudentDownloadQuotas([]), null);
  assert.equal(validateStudentDownloadQuotas([{ userId: 'a', monthlyDownloadGB: 2 }, { userId: 'b', monthlyDownloadGB: 0.5 }]), null);
  assert.match(validateStudentDownloadQuotas({ userId: 'a' }), /must be a list/);
  for (const gb of [0, -1, 'abc', '', null, undefined]) {
    assert.match(validateStudentDownloadQuotas([{ userId: 'a', monthlyDownloadGB: gb }]), /greater than 0/, String(gb));
  }
  assert.match(validateStudentDownloadQuotas([{ monthlyDownloadGB: 2 }]), /needs a userId/);
  assert.match(validateStudentDownloadQuotas([{ userId: 'a', monthlyDownloadGB: 1 }, { userId: 'a', monthlyDownloadGB: 2 }]), /more than one row/);
});
