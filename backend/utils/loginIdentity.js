/** Normalize login id (username). */
export function normalizeLoginId(value) {
  return String(value || '').trim().toLowerCase();
}

/** 3–40 chars: letters, numbers, underscore, dot, hyphen */
export function isValidUsername(value) {
  const u = normalizeLoginId(value);
  return /^[a-z0-9._-]{3,40}$/.test(u);
}

export function usernameFromEmail(email, fallback = 'user') {
  const local = String(email || '').split('@')[0].replace(/[^a-z0-9._-]/gi, '').toLowerCase();
  const base = local || fallback;
  return base.slice(0, 40);
}

/** Mongo filter: match stored username or legacy email login. */
export function buildAccountLookupFilter(loginId) {
  const normalized = normalizeLoginId(loginId);
  if (!normalized) return null;
  return {
    $or: [{ username: normalized }, { email: normalized }],
  };
}

export function resolveLoginIdFromBody(body) {
  return normalizeLoginId(body?.username || body?.email || body?.login || '');
}

/** Optional contact email — omit field when blank (avoids duplicate '' in MongoDB). */
export function normalizeOptionalContactEmail(email) {
  const v = String(email ?? '').trim().toLowerCase();
  if (!v || v === 'null' || v === 'undefined') return undefined;
  return v;
}

/** Remove legacy empty contact emails that break unique indexes. */
export async function purgeEmptyContactEmails(Model, extraFilter = {}) {
  if (!Model?.updateMany) return 0;
  const res = await Model.updateMany(
    {
      ...extraFilter,
      $or: [
        { email: '' },
        { email: null },
        { email: { $exists: true, $regex: /^\s*$/ } },
      ],
    },
    { $unset: { email: '' } },
  );
  return res.modifiedCount ?? 0;
}

export async function dropLegacyEmailIndexes(collection) {
  const indexes = await collection.indexes();
  for (const idx of indexes) {
    const name = idx.name;
    if (name === '_id_') continue;
    if (idx.key?.email !== 1) continue;
    if (name === 'email_1_sparse' && idx.sparse && !idx.unique) continue;
    if (!idx.unique && name !== 'email_1') continue;
    try {
      await collection.dropIndex(name);
      console.log(`Dropped legacy email index: ${collection.collectionName}.${name}`);
    } catch (err) {
      console.warn(
        `Could not drop ${collection.collectionName}.${name}:`,
        err?.message || err,
      );
    }
  }
}

export async function ensureSparseEmailIndex(collection) {
  try {
    await collection.createIndex(
      { email: 1 },
      { sparse: true, unique: false, name: 'email_1_sparse' },
    );
  } catch (err) {
    if (!/already exists/i.test(String(err?.message || ''))) throw err;
  }
}

/**
 * Teachers log in with username — contact email is optional.
 * Drop legacy unique email indexes (they break when email is omitted) and purge empty values.
 */
export async function ensureTeacherContactEmailIndex(Teacher) {
  if (!Teacher?.collection) return;
  await dropLegacyEmailIndexes(Teacher.collection);
  await purgeEmptyContactEmails(Teacher);
  await ensureSparseEmailIndex(Teacher.collection);
}

/** Remove blank registration numbers that break the sparse unique index. */
export async function purgeEmptyRegistrationNumbers(Model, extraFilter = {}) {
  if (!Model?.updateMany) return 0;
  const res = await Model.updateMany(
    {
      ...extraFilter,
      $or: [
        { registrationNumber: '' },
        { registrationNumber: null },
        { registrationNumber: { $exists: true, $regex: /^\s*$/ } },
      ],
    },
    { $unset: { registrationNumber: '' } },
  );
  return res.modifiedCount ?? 0;
}

/** Admins/students: drop blank emails and rebuild email index (non-unique sparse). */
export async function ensureUserOptionalEmailIndex(User) {
  if (!User?.collection) return;
  await dropLegacyEmailIndexes(User.collection);
  await purgeEmptyContactEmails(User);
  await purgeEmptyRegistrationNumbers(User);
  await ensureSparseEmailIndex(User.collection);
}

/** Validate contact email only when the user entered a value (field stays optional). */
export function isValidOptionalContactEmail(email) {
  const v = String(email || '').trim();
  if (!v) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/** Human-readable message for MongoDB E11000 duplicate key errors. */
export function formatDuplicateKeyError(err, labels = {}) {
  if (err?.code !== 11000) return null;
  const keys = err.keyPattern ? Object.keys(err.keyPattern) : [];
  const valueFor = (field) => {
    const v = err.keyValue?.[field];
    return v === undefined || v === null ? '' : String(v);
  };
  if (keys.includes('username')) {
    const v = valueFor('username');
    return (
      labels.username ||
      (v ? `Username "${v}" is already taken` : 'This username is already taken')
    );
  }
  if (keys.includes('email')) {
    const ev = err.keyValue?.email;
    if (ev === '' || ev == null) {
      return (
        labels.emailEmpty ||
        'Could not save — retry once. If it still fails, restart the API server so it can repair the email index.'
      );
    }
    return labels.email || 'This contact email is already in use';
  }
  if (keys.includes('schoolCode')) {
    const v = valueFor('schoolCode');
    return (
      labels.schoolCode ||
      (v
        ? `School code "${v}" is already in use. Pick a different code.`
        : 'A school with this school code already exists.')
    );
  }
  if (keys.includes('adminUserId')) {
    return labels.adminUserId || 'This school is already linked to an admin account.';
  }
  if (keys.includes('registrationNumber')) {
    const v = valueFor('registrationNumber');
    if (!v) {
      return (
        labels.registrationNumberEmpty ||
        'Could not save account — retry once. If it persists, restart the API server to repair registration numbers.'
      );
    }
    return (
      labels.registrationNumber ||
      `Registration number "${v}" is already in use`
    );
  }
  const firstKey = keys[0];
  const firstVal = firstKey ? valueFor(firstKey) : '';
  if (firstKey && firstVal) {
    return `A record with ${firstKey} "${firstVal}" already exists`;
  }
  return labels.default || 'A record with this value already exists';
}

export function matchSuperAdminCredential(credentialsList, loginId, password) {
  const id = normalizeLoginId(loginId);
  return credentialsList.find((cred) => {
    const credUser = normalizeLoginId(cred.username || cred.email || '');
    return credUser === id && cred.password === password;
  });
}
