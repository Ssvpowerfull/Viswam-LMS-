import test from 'node:test';
import assert from 'node:assert/strict';
import { decideRouteAccess, requiredRoleForPath } from './route-roles.ts';

const users = {
  none: null,
  student: { role: 'student' },
  teacher: { role: 'teacher' },
  admin: { role: 'admin' },
  superAdmin: { role: 'super-admin' },
};

test('HUI-012: staff prefixes need their own role; lookalike paths are not staff routes', () => {
  assert.equal(requiredRoleForPath('/super-admin/dashboard'), 'super-admin');
  assert.equal(requiredRoleForPath('/super-admin'), 'super-admin');
  assert.equal(requiredRoleForPath('/admin/timetable'), 'admin');
  assert.equal(requiredRoleForPath('/teacher/abacus/practice'), 'teacher');
  for (const p of ['/', '/dashboard', '/administrator', '/teachers', '/abacus/teacher', '/student/abacus']) {
    assert.equal(requiredRoleForPath(p), null, p);
  }
});

test('HUI-012: route matrix (no session / student / teacher / admin / super-admin)', () => {
  const cases: Array<[string, keyof typeof users, string]> = [
    ['/super-admin/dashboard', 'none', '/'],
    ['/super-admin/dashboard', 'student', '/dashboard'],
    ['/super-admin/dashboard', 'teacher', '/teacher/dashboard'],
    ['/super-admin/dashboard', 'admin', '/admin/dashboard'],
    ['/super-admin/dashboard', 'superAdmin', 'allow'],
    ['/admin/dashboard', 'none', '/'],
    ['/admin/dashboard', 'student', '/dashboard'],
    ['/admin/dashboard', 'teacher', '/teacher/dashboard'],
    ['/admin/dashboard', 'admin', 'allow'],
    ['/admin/dashboard', 'superAdmin', '/super-admin/dashboard'],
    ['/teacher/dashboard', 'none', '/'],
    ['/teacher/dashboard', 'student', '/dashboard'],
    ['/teacher/dashboard', 'teacher', 'allow'],
    ['/teacher/dashboard', 'admin', '/admin/dashboard'],
    ['/dashboard', 'none', 'allow'],
  ];
  for (const [path, who, expected] of cases) {
    const got = decideRouteAccess(path, users[who]);
    assert.equal(got.kind === 'allow' ? 'allow' : got.to, expected, `${who} → ${path}`);
  }
});
