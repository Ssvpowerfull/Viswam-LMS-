import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicRegistrationRole } from '../utils/publicRegistrationRole.js';

test('HUI-074: missing or student role registers a student', () => {
  for (const role of [undefined, null, '', 'student']) {
    assert.equal(resolvePublicRegistrationRole(role), 'student');
  }
});

test('HUI-074: every privileged or unknown role is refused', () => {
  for (const role of ['admin', 'teacher', 'super-admin', 'Admin', 'STUDENT ', 'superadmin', ['admin'], { $ne: 'student' }, 1]) {
    assert.equal(resolvePublicRegistrationRole(role), null, `role ${JSON.stringify(role)}`);
  }
});

test('sign-up username: from the email, valid, and unique', async () => {
  const { pickAvailableUsername } = await import('../utils/publicRegistrationRole.js');
  const taken = new Set(['ravi', 'ravi1']);
  const isTaken = async (u) => taken.has(u);
  assert.equal(await pickAvailableUsername('Ravi@School.com', isTaken), 'ravi2');
  assert.equal(await pickAvailableUsername('a.b+tag@x.io', isTaken), 'a.btag');
  assert.equal(await pickAvailableUsername('ab@x.io', isTaken), 'studentab');
  const long = await pickAvailableUsername(`${'x'.repeat(60)}@x.io`, isTaken);
  assert.match(long, /^[a-z0-9._-]{3,40}$/);
});
