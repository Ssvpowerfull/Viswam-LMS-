import crypto from 'crypto';
import AuthSession from '../models/AuthSession.js';

export function accountKeyForRole(role, userId, productLine) {
  const id = String(userId || '').trim();
  if (role === 'super-admin') {
    return `super-admin:${id || 'super-admin-001'}`;
  }
  if (productLine === 'ABACUS') {
    if (role === 'teacher') return `abacus-teacher:${id}`;
    if (role === 'student') return `abacus-student:${id}`;
  }
  if (role === 'teacher') return `teacher:${id}`;
  return `user:${id}`;
}

/** Issue a new session id and persist it (invalidates prior logins for this account). */
export async function rotateActiveSession(role, userId, productLine) {
  const accountKey = accountKeyForRole(role, userId, productLine);
  const sessionId = crypto.randomUUID();
  await AuthSession.findOneAndUpdate(
    { accountKey },
    { $set: { sessionId, updatedAt: new Date() } },
    { upsert: true, new: true },
  );
  return sessionId;
}

/** Returns true when the JWT session id matches the stored active session. */
export async function isActiveSession(decoded) {
  const role = decoded?.role;
  const userId = decoded?.userId || decoded?.id;
  if (!role || !userId) return false;

  // Super-admins often use mobile + desktop together; do not kick older sessions.
  if (role === 'super-admin') return true;

  const accountKey = accountKeyForRole(role, userId, decoded?.productLine);
  const row = await AuthSession.findOne({ accountKey }).select('sessionId receiverSessionId').lean();
  if (!row?.sessionId) return true;

  const sessionId = decoded?.sessionId;
  if (!sessionId) return false;

  if (String(row.sessionId) === String(sessionId)) return true;
  return Boolean(row.receiverSessionId) && String(row.receiverSessionId) === String(sessionId);
}

/** TV receiver login keeps the existing phone/desktop session alive. */
export async function issueReceiverSession(role, userId, productLine) {
  const accountKey = accountKeyForRole(role, userId, productLine);
  const receiverSessionId = crypto.randomUUID();
  const existing = await AuthSession.findOne({ accountKey }).select('sessionId').lean();
  if (!existing) {
    await AuthSession.create({
      accountKey,
      sessionId: `pending-${crypto.randomUUID()}`,
      receiverSessionId,
      updatedAt: new Date(),
    });
  } else {
    await AuthSession.updateOne(
      { accountKey },
      { $set: { receiverSessionId, updatedAt: new Date() } },
    );
  }
  return receiverSessionId;
}

export async function clearReceiverSession(role, userId, productLine) {
  const accountKey = accountKeyForRole(role, userId, productLine);
  await AuthSession.updateOne({ accountKey }, { $set: { receiverSessionId: '', updatedAt: new Date() } });
}
