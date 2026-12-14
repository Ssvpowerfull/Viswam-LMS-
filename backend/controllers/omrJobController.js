import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import OmrScanJob from '../models/OmrScanJob.js';
import { processTeacherOmrSheet } from './omrController.js';
import { hydrateOmrStudentNames } from '../services/omrRoster.js';

const terminal = ['COMPLETED', 'NEEDS_REVIEW', 'FAILED'];
const ownerOf = req => String(req.user?._id || req.user?.id || req.user?.userId || req.teacherId || '');
const view = job => ({ id: String(job._id), sessionId: job.sessionId, captureId: job.captureId,
  state: job.state, progress: job.progress, stage: job.stage, result: job.result,
  error: job.error, timings: job.timings, createdAt: job.createdAt, updatedAt: job.updatedAt });
const remove = file => file?.path && fs.unlink(file.path).catch(() => {});
const fileExists = async (filePath) => {
  if (!filePath) return false;
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
};
let indexes;
function ensureIndexes() {
  if (!indexes) indexes = OmrScanJob.createIndexes().catch(error => { indexes = null; throw error; });
  return indexes;
}

function jobInputFrom(req) {
  return {
    file: req.file,
    body: {
      assessmentId: req.body.assessmentId,
      section: req.body.section,
      manualQuad: req.body.manualQuad,
    },
    user: req.user,
    protocol: req.protocol,
    host: req.get('host'),
  };
}

/** Re-queue with a fresh upload when the prior job finished or its photo is gone. */
async function shouldReplaceJob(job) {
  if (!job) return false;
  if (terminal.includes(job.state)) return true;
  if (!(await fileExists(job.input?.file?.path))) return true;
  return false;
}

export async function createOmrJob(req, res) {
  let retained = false;
  try {
    const owner = ownerOf(req);
    const { sessionId, captureId } = req.body || {};
    if (!owner || !req.file || !/^[\w-]{1,100}$/.test(sessionId || '') || !/^[\w-]{1,100}$/.test(captureId || '')) {
      return res.status(400).json({ message: 'Image, sessionId and captureId are required' });
    }
    const key = { owner, sessionId, captureId };
    await ensureIndexes();
    let job = await OmrScanJob.findOne(key).lean();

    if (!job) {
      if (await OmrScanJob.countDocuments({ owner, state: { $nin: terminal } }) >= 200) {
        return res.status(429).json({ message: 'Queue full. Keep the capture and retry after some jobs finish.' });
      }
      try {
        job = await OmrScanJob.create({ ...key, input: jobInputFrom(req) });
        retained = true;
        return res.status(202).json({ data: view(job) });
      } catch (error) {
        if (error.code !== 11000) throw error;
        job = await OmrScanJob.findOne(key).lean();
      }
    }

    if (job && await shouldReplaceJob(job)) {
      const previous = job.input?.file;
      job = await OmrScanJob.findOneAndUpdate(
        key,
        {
          $set: {
            state: 'QUEUED',
            progress: 0,
            stage: 'Waiting for worker',
            input: jobInputFrom(req),
            error: null,
            result: null,
            timings: {},
            startedAt: null,
            finishedAt: null,
          },
          $unset: { lease: 1, leaseUntil: 1 },
        },
        { new: true },
      ).lean();
      retained = true;
      if (previous?.path && previous.path !== req.file.path) await remove(previous);
      return res.status(202).json({ data: view(job) });
    }

    // Idempotent: same capture already queued/processing with a live photo.
    return res.status(202).json({ data: view(job) });
  } catch (error) { return res.status(500).json({ message: error.message }); }
  finally { if (!retained) await remove(req.file); }
}

export async function listOmrJobs(req, res) {
  try {
    const ids = String(req.query.ids || '').split(',').filter(id => mongoose.isValidObjectId(id)).slice(0, 200);
    const jobs = await OmrScanJob.find({ owner: ownerOf(req), sessionId: String(req.query.sessionId || ''),
      ...(req.query.ids ? { _id: { $in: ids } } : {}) })
      .sort({ createdAt: 1 }).limit(1000).lean();
    await hydrateOmrStudentNames(jobs.map(job => job.result).filter(Boolean));
    res.set('Cache-Control', 'no-store').json({ data: jobs.map(view) });
  } catch (error) { res.status(500).json({ message: error.message }); }
}

export async function retryOmrJob(req, res) {
  try {
    if (!mongoose.isValidObjectId(req.params.jobId)) return res.status(400).json({ message: 'Invalid job ID' });
    const current = await OmrScanJob.findOne({
      _id: req.params.jobId,
      owner: ownerOf(req),
      state: { $in: ['FAILED', 'NEEDS_REVIEW'] },
    }).lean();
    if (!current) return res.status(409).json({ message: 'Job is unavailable or already processing' });
    if (!(await fileExists(current.input?.file?.path))) {
      return res.status(409).json({
        message: 'Original photo is no longer on the server. Remove this sheet and scan again.',
      });
    }
    const job = await OmrScanJob.findOneAndUpdate({ _id: current._id, owner: ownerOf(req),
      state: { $in: ['FAILED', 'NEEDS_REVIEW'] } }, { $set: { state: 'QUEUED', progress: 0,
      stage: 'Retry queued', error: null, result: null, timings: {} },
      $unset: { lease: 1, leaseUntil: 1, finishedAt: 1 } }, { new: true }).lean();
    if (!job) return res.status(409).json({ message: 'Job is unavailable or already processing' });
    res.json({ data: view(job) });
  } catch (error) { res.status(500).json({ message: error.message }); }
}

let running = 0;
let claiming = false;
const concurrency = Math.max(1, Math.min(4, Number(process.env.OMR_JOB_CONCURRENCY) || 2));
async function execute(job) {
  const start = Date.now();
  let writes = Promise.resolve();
  const timings = {};
  const inputFile = job.input?.file;
  let finalState = 'FAILED';
  const update = (progress, stage) => {
    timings[stage] = Date.now() - start;
    writes = writes.then(() => OmrScanJob.updateOne({ _id: job._id, lease: job.lease }, { $set: {
      progress, stage, state: progress >= 90 ? 'VALIDATING' : 'PROCESSING', timings,
    } }));
    // Keep progress write failures from becoming unhandled rejections.
    writes = writes.catch(error => console.error('[omr-job] progress persistence', error.message));
  };
  const heartbeat = setInterval(() => {
    void OmrScanJob.updateOne({ _id: job._id, lease: job.lease },
      { $set: { leaseUntil: new Date(Date.now() + 120000) } }).catch(() => {});
  }, 20000);
  try {
    if (!(await fileExists(inputFile?.path))) {
      finalState = 'FAILED';
      await OmrScanJob.updateOne({ _id: job._id, lease: job.lease }, { $set: {
        state: 'FAILED',
        progress: 100,
        error: 'Photo missing on server. Remove this sheet and scan again.',
        stage: 'Processing failed',
        finishedAt: new Date(),
        timings: { ...timings, totalMs: Date.now() - start },
      }, $unset: { lease: 1, leaseUntil: 1 } });
      return;
    }
    let response, status = 200;
    await processTeacherOmrSheet({ ...job.input, preserveOmrInput: true, onOmrProgress: update,
      get: name => name === 'host' ? job.input.host : undefined }, {
      status(code) { status = code; return this; }, json(body) { response = body; return this; },
    });
    update(95, 'Validation complete; storing result');
    await writes;
    const result = response?.data;
    // Resolve imported names on every job read instead of retaining deleted data.
    if (result?.studentNameSource === 'roster') result.studentName = undefined;
    const failed = status >= 400 || !result;
    // Phone photos always emit routine alignment/quality warnings
    // (low-res-input, column-offset, blank-rescue, …). Those must not force
    // NEEDS_REVIEW or auto-captured sheets never reach the teacher's list.
    const routineWarning = (warning) =>
      /^(low-res-input|weak-align-lock|q\d+-blank-rescue|q\d+-shape-rejected|q\d+-spacing-anomaly|column-offset|column-shear|grid-offset|ring-align|answer-zone|answer-row-shift|roll-|program-test|header-offset|soft-fallback|clarity|upscale)/i.test(
        String(warning || ''),
      );
    const reviewWarnings = Array.isArray(result?.warnings)
      ? result.warnings.filter((warning) => !routineWarning(warning))
      : [];
    const needsReview = Boolean(
      result &&
        (!result.ok ||
          !result.correctedImageUrl ||
          !result.rollNumberComplete ||
          result.alreadyScanned ||
          result.programMismatch ||
          (Array.isArray(result.uncertain) && result.uncertain.length > 0) ||
          (Array.isArray(result.multiMarkedQuestions) && result.multiMarkedQuestions.length > 0) ||
          reviewWarnings.length > 0),
    );
    finalState = failed ? 'FAILED' : needsReview ? 'NEEDS_REVIEW' : 'COMPLETED';
    await OmrScanJob.updateOne({ _id: job._id, lease: job.lease }, { $set: {
      state: finalState,
      progress: 100, stage: 'Result stored', result, error: response?.message || result?.error,
      finishedAt: new Date(), timings: { ...timings, totalMs: Date.now() - start },
    }, $unset: { lease: 1, leaseUntil: 1 } });
  } catch (error) {
    await writes;
    finalState = 'FAILED';
    await OmrScanJob.updateOne({ _id: job._id, lease: job.lease }, { $set: {
      state: 'FAILED', error: error.message, stage: 'Processing failed', finishedAt: new Date(),
    }, $unset: { lease: 1, leaseUntil: 1 } }).catch(() => {});
  } finally {
    clearInterval(heartbeat);
    running--;
    // FAILED and NEEDS_REVIEW jobs can be retried (retryOmrJob), so both keep their photo; free disk
    // only after a clean read. shortcut: unsubmitted job photos are not swept yet; add them to the
    // 7-day OMR photo sweep if disk use grows.
    if (finalState === 'COMPLETED') await remove(inputFile);
  }
}

// Mongo-backed atomic claims survive restarts. Shared upload storage is required
// when running multiple API instances; each lease fences stale status writes.
const timer = setInterval(async () => {
  if (claiming || running >= concurrency || mongoose.connection.readyState !== 1) return;
  claiming = true;
  try {
    await ensureIndexes();
    while (running < concurrency) {
      const job = await OmrScanJob.findOneAndUpdate({ $or: [{ state: 'QUEUED' }, {
        state: { $in: ['PROCESSING', 'VALIDATING'] }, leaseUntil: { $lt: new Date() },
      }] }, { $set: { state: 'PROCESSING', progress: 5, stage: 'Image validation',
        lease: randomUUID(), leaseUntil: new Date(Date.now() + 120000), startedAt: new Date() } },
      { sort: { createdAt: 1 }, new: true }).lean();
      if (!job) break;
      running++;
      void execute(job);
    }
  } catch (error) { console.error('[omr-job] claim failed', error.message); }
  finally { claiming = false; }
}, 500);
timer.unref();
