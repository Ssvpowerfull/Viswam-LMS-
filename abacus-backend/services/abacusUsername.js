import AbacusStudent from '../models/AbacusStudent.js';
import AbacusTeacher from '../models/AbacusTeacher.js';
import { legacyAbacusEmail, normalizeAbacusLogin } from '../constants/abacusCatalog.js';

/** First 4 letters of school name (uppercase, letters only). */
export function getSchoolLetterPrefix(school) {
  const name = String(school?.name || '').trim();
  const code = String(school?.schoolCode || '').trim();
  const fromName = name.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromName.length >= 4) return fromName.slice(0, 4);
  const fromCode = code.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromCode.length >= 4) return fromCode.slice(0, 4);
  return `${fromName}${fromCode}`.slice(0, 4).padEnd(4, 'X');
}

/** Student: {SCHOOL4}ABS + 5 digits — e.g. DEMOABS00001 */
export function getStudentUsernameBase(school) {
  return `${getSchoolLetterPrefix(school)}ABS`;
}

/** Teacher: {SCHOOL4}ABS + tech + 3 digits — e.g. DEMOABStech001 */
export function getTeacherUsernameBase(school) {
  return `${getSchoolLetterPrefix(school)}ABStech`;
}

/** Stored login id for the email field (bare username, lowercase). */
export function usernameToEmail(username) {
  return normalizeAbacusLogin(username);
}

export function emailToUsername(email) {
  const login = normalizeAbacusLogin(email);
  return login ? login.toUpperCase() : '';
}

export function abacusLoginLookupFilter(loginId) {
  const login = normalizeAbacusLogin(loginId);
  if (!login) return null;
  const legacy = legacyAbacusEmail(login);
  const escaped = login.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const caseInsensitive = { $regex: new RegExp(`^${escaped}$`, 'i') };
  return {
    $or: [
      { email: login },
      { email: legacy },
      { email: caseInsensitive },
      { username: caseInsensitive },
    ],
  };
}

/** Normalize stored login fields after lookup (email bare lowercase, username display form). */
export function normalizeAbacusIdentityFields(email, username) {
  const normalizedEmail = normalizeAbacusLogin(email || username);
  const displayUsername =
    String(username || '').trim() || emailToUsername(normalizedEmail) || normalizedEmail;
  return {
    email: normalizedEmail,
    username: emailToUsername(normalizedEmail) || displayUsername,
  };
}

function parseStudentSuffix(base, value) {
  const re = new RegExp(`^${base}(\\d{5})$`, 'i');
  const m = String(value || '').trim().match(re);
  return m ? parseInt(m[1], 10) : 0;
}

function parseTeacherSuffix(base, value) {
  const re = new RegExp(`^${base}(\\d{3})$`, 'i');
  const m = String(value || '').trim().match(re);
  return m ? parseInt(m[1], 10) : 0;
}

export async function previewStudentUsername(school) {
  const base = getStudentUsernameBase(school);
  const rows = await AbacusStudent.find()
    .select('username email schoolId')
    .lean();
  let max = 0;
  for (const row of rows) {
    const id = row.username || emailToUsername(row.email);
    max = Math.max(max, parseStudentSuffix(base, id));
  }
  const next = max + 1;
  if (next > 99999) throw new Error('Student username limit reached');
  return `${base}${String(next).padStart(5, '0')}`;
}

export async function previewTeacherUsername(school) {
  const base = getTeacherUsernameBase(school);
  const rows = await AbacusTeacher.find()
    .select('username email schoolId')
    .lean();
  let max = 0;
  for (const row of rows) {
    const id = row.username || emailToUsername(row.email);
    max = Math.max(max, parseTeacherSuffix(base, id));
  }
  const next = max + 1;
  if (next > 999) throw new Error('Teacher username limit reached');
  return `${base}${String(next).padStart(3, '0')}`;
}

export async function allocateStudentUsername(school) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const username = await previewStudentUsername(school);
    const taken = await AbacusStudent.findOne(abacusLoginLookupFilter(username)).lean();
    if (!taken) return username;
  }
  throw new Error('Could not allocate student username');
}

export async function allocateTeacherUsername(school) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const username = await previewTeacherUsername(school);
    const taken = await AbacusTeacher.findOne(abacusLoginLookupFilter(username)).lean();
    if (!taken) return username;
  }
  throw new Error('Could not allocate teacher username');
}
