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

export function matchSuperAdminCredential(credentialsList, loginId, password) {
  const id = normalizeLoginId(loginId);
  return credentialsList.find((cred) => {
    const credUser = normalizeLoginId(cred.username || cred.email || '');
    return credUser === id && cred.password === password;
  });
}
