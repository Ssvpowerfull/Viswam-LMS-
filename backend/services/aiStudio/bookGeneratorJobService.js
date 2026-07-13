import crypto from 'crypto';

const JOB_TTL_MS = Number(process.env.BOOK_GENERATOR_JOB_TTL_MS) || 2 * 60 * 60 * 1000;

/** In-memory jobs — lost on server restart (documented limitation). */
const jobs = new Map();
const activeJobsByKey = new Map();

function jobScopeKey(meta) {
  return [meta.toolSlug, meta.bookId, meta.topicName || meta.topic, meta.subtopicName || meta.subtopic].join('|');
}

function pruneJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (now - job.createdAt > JOB_TTL_MS) jobs.delete(id);
  }
}

export function createBookGeneratorJob(meta) {
  pruneJobs();
  const scope = jobScopeKey(meta);
  const active = activeJobsByKey.get(scope);
  if (active && jobs.get(active)?.status !== 'completed' && jobs.get(active)?.status !== 'failed') {
    return { conflict: true, jobId: active, job: jobs.get(active) };
  }
  const id = crypto.randomBytes(12).toString('hex');
  const job = {
    id,
    status: 'queued',
    progress: 'Queued…',
    done: false,
    result: null,
    error: null,
    meta,
    createdAt: Date.now(),
  };
  jobs.set(id, job);
  activeJobsByKey.set(scope, id);
  return { conflict: false, jobId: id, job };
}

export function getBookGeneratorJob(jobId) {
  return jobs.get(jobId) || null;
}

export function findActiveBookGeneratorJob(meta) {
  const id = activeJobsByKey.get(jobScopeKey(meta));
  if (!id) return null;
  const job = jobs.get(id);
  if (!job || job.done) return null;
  return job;
}

export function updateBookGeneratorJob(jobId, patch) {
  const job = jobs.get(jobId);
  if (!job) return null;
  Object.assign(job, patch);
  if (patch.status === 'completed' || patch.status === 'failed') {
    job.done = true;
    const scope = jobScopeKey(job.meta || {});
    if (activeJobsByKey.get(scope) === jobId) activeJobsByKey.delete(scope);
  }
  return job;
}

export async function runBookGeneratorJob(jobId, runner) {
  const job = jobs.get(jobId);
  if (!job) return;
  updateBookGeneratorJob(jobId, { status: 'running', progress: 'Starting…' });
  try {
    const result = await runner((progress) => updateBookGeneratorJob(jobId, { progress }));
    if (result?.savedCount === 0 && (result?.failedCount > 0 || result?.lastError)) {
      updateBookGeneratorJob(jobId, {
        status: 'failed',
        progress: 'Generation failed',
        result,
        error: result.lastError || `All ${result.failedCount || 1} generation slot(s) failed`,
      });
      return;
    }
    updateBookGeneratorJob(jobId, { status: 'completed', progress: 'Done', result });
  } catch (err) {
    updateBookGeneratorJob(jobId, {
      status: 'failed',
      progress: 'Failed',
      error: err?.message || 'Batch failed',
    });
  }
}
