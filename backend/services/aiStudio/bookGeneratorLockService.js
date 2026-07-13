import AiGenerationLock from '../../models/AiGenerationLock.js';

const LOCK_TTL_MS = (Number(process.env.AI_GENERATOR_LOCK_TTL_MINUTES) || 15) * 60 * 1000;
const STALE_MS = (Number(process.env.AI_GENERATOR_STALE_LOCK_MINUTES) || 8) * 60 * 1000;

export function buildLockScopeKey({ toolSlug, board, className, classNumber, subject, subjectName, topic, topicName, subtopic, subtopicName, bookId }) {
  const cls = className || classNumber || '';
  const subj = subjectName || subject || '';
  const top = topicName || topic || '';
  const sub = subtopicName || subtopic || '';
  const bookSuffix = bookId ? `::book:${bookId}` : '';
  return [toolSlug, board || '', cls, subj, top, `${sub}${bookSuffix}`].join('|');
}

export async function releaseExpiredLocks() {
  await AiGenerationLock.deleteMany({ expiresAt: { $lt: new Date() } });
}

export async function acquireGenerationLock(scopeKey, lockedBy) {
  await releaseExpiredLocks();
  const existing = await AiGenerationLock.findOne({ scopeKey });
  if (existing) {
    const age = Date.now() - new Date(existing.createdAt).getTime();
    if (age < STALE_MS) {
      return { acquired: false, scopeKey, lockedBy: existing.lockedBy };
    }
    await AiGenerationLock.deleteOne({ _id: existing._id });
  }
  const expiresAt = new Date(Date.now() + LOCK_TTL_MS);
  try {
    await AiGenerationLock.create({ scopeKey, lockedBy: String(lockedBy || ''), expiresAt });
    return { acquired: true, scopeKey };
  } catch {
    return { acquired: false, scopeKey };
  }
}

export async function releaseGenerationLock(scopeKey) {
  await AiGenerationLock.deleteOne({ scopeKey });
}
