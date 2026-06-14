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
  const v = String(email || '').trim().toLowerCase();
  return v || undefined;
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
  if (keys.includes('username')) {
    return labels.username || 'This username is already taken';
  }
  if (keys.includes('email')) {
    return labels.email || 'This contact email is already in use';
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
