/**
 * HUI-074: public self-registration may only create students. Admin, teacher and super-admin
 * accounts are provisioned by a super-admin (POST /api/super-admin/admins, /teachers).
 * Returns 'student' for a missing or 'student' role, otherwise null (caller answers 400).
 */
export function resolvePublicRegistrationRole(requested) {
  if (requested === undefined || requested === null || requested === '') return 'student';
  return requested === 'student' ? 'student' : null;
}

export const PUBLIC_REGISTRATION_ROLE_ERROR =
  'Only student accounts can be created here. Staff accounts are created by your administrator.';

/**
 * Public sign-up has no username field, but User.username is required and unique. Derive one from the
 * email (the student can sign in with either) and add a number until it is free.
 * `isTaken(username)` → Promise<boolean>.
 */
export async function pickAvailableUsername(email, isTaken) {
  const local = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const base = (local.length >= 3 ? local : `student${local}`).slice(0, 34);
  for (let n = 0; n < 1000; n += 1) {
    const candidate = n === 0 ? base : `${base}${n}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error(`No free username for ${base}`);
}
