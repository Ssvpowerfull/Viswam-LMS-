import mongoose from 'mongoose';
import Progress from '../models/OttWatchProgress.js';
import Daily from '../models/OttDailyActivity.js';

/**
 * Cumulative session/day receipts make offline retries and lost responses safe.
 * Returns null (caller falls back to the plain delta write) instead of throwing:
 * a rejected heartbeat would sit at the head of the client's offline outbox and
 * block every later snapshot, so watch time must never be refused outright.
 */
export function parseWatchSession(payload, now = new Date()) {
  if (!payload.watchSessionId) return null;
  const seconds = Number(payload.sessionWatchSeconds);
  if (!/^[a-zA-Z0-9-]{10,100}$/.test(String(payload.watchSessionId)) ||
      !Number.isFinite(seconds) || seconds < 0 || seconds > 172800) {
    return null;
  }
  let watchedAt = new Date(payload.watchedAt || now);
  // Device clocks drift; a future timestamp is clamped to server time rather than rejected.
  if (!Number.isFinite(watchedAt.getTime())) watchedAt = new Date(now);
  if (watchedAt.getTime() > now.getTime()) watchedAt = new Date(now);
  const dayKey = watchedAt.toISOString().slice(0, 10);
  return { seconds, watchedAt, dayKey, monthKey: dayKey.slice(0, 7), key: `${payload.contentId}-${payload.watchSessionId}-${dayKey}` };
}

const amount = (path) => ({ $ifNull: [`$${path}`, 0] });
const add = (path) => ({ $add: [amount(path), '$_ottDelta'] });

const TRACKED_PLATFORMS = new Set(['mobile', 'desktop', 'web']);

export async function saveWatchSession(userId, contentId, schoolId, session, fields, mode, platform = 'unknown', tutorialDayKey = '') {
  const monthPath = `monthlyProgress.${session.monthKey}`;
  const receiptPath = `${monthPath}.sessions.${session.key}`;
  const clientPlatform = TRACKED_PLATFORMS.has(platform) ? platform : '';
  const latest = { $gte: [session.watchedAt, { $ifNull: ['$lastWatchedAt', new Date(0)] }] };
  const hasPercent = Number.isFinite(Number(fields.progressPercent)) && Number(fields.progressPercent) >= 0
    && fields.durationSeconds > 0;
  const set = {
    title: fields.title === undefined ? '$title' : { $literal: fields.title },
    positionSeconds: { $cond: [latest, fields.positionSeconds, '$positionSeconds'] },
    durationSeconds: fields.durationSeconds > 0
      ? { $cond: [latest, fields.durationSeconds, '$durationSeconds'] }
      : '$durationSeconds',
    progressPercent: hasPercent
      ? { $cond: [latest, fields.progressPercent, '$progressPercent'] }
      : '$progressPercent',
    completed: { $or: [{ $ifNull: ['$completed', false] }, !!fields.completed] },
    lastWatchedAt: { $max: ['$lastWatchedAt', session.watchedAt] },
    watchTimeSeconds: add('watchTimeSeconds'),
    [receiptPath]: { $max: [amount(receiptPath), session.seconds] },
    [`${monthPath}.watchTimeSeconds`]: add(`${monthPath}.watchTimeSeconds`),
    [`${monthPath}.lastWatchedAt`]: { $max: [`$${monthPath}.lastWatchedAt`, session.watchedAt] },
  };
  if (hasPercent) {
    set[`${monthPath}.progressPercent`] = { $max: [amount(`${monthPath}.progressPercent`), fields.progressPercent] };
  }
  if (schoolId) set.schoolId = new mongoose.Types.ObjectId(String(schoolId));
  if (fields.subjectId && mongoose.Types.ObjectId.isValid(String(fields.subjectId))) set.subjectId = new mongoose.Types.ObjectId(String(fields.subjectId));
  if (mode === 'stream' || mode === 'download') {
    set[`${mode}.watchTimeSeconds`] = add(`${mode}.watchTimeSeconds`);
    set[`${mode}.lastWatchedAt`] = { $max: [`$${mode}.lastWatchedAt`, session.watchedAt] };
    if (hasPercent) {
      set[`${mode}.progressPercent`] = { $max: [amount(`${mode}.progressPercent`), fields.progressPercent] };
    }
  }
  if (clientPlatform) {
    set[`platformSeconds.${clientPlatform}`] = add(`platformSeconds.${clientPlatform}`);
    set[`${monthPath}.platformSeconds.${clientPlatform}`] = add(`${monthPath}.platformSeconds.${clientPlatform}`);
  }
  const update = [
    { $set: { _ottDelta: { $max: [0, { $subtract: [session.seconds, amount(receiptPath)] }] } } },
    { $set: set }, { $unset: '_ottDelta' },
  ];
  const query = { userId, contentId };
  let row;
  try { row = await Progress.findOneAndUpdate(query, update, { upsert: true, new: true }).lean(); }
  catch (error) {
    if (error?.code !== 11000) throw error;
    row = await Progress.findOneAndUpdate(query, update, { new: true }).lean();
  }

  // Independently idempotent: retry repairs this ledger even if the progress
  // write succeeded and the daily write or response failed previously.
  if (schoolId && session.seconds > 0) {
    const dailyReceipt = `sessions.${session.key}`;
    const dailyDelta = { $max: [0, { $subtract: [session.seconds, amount(dailyReceipt)] }] };
    const dailySet = {
      schoolId: new mongoose.Types.ObjectId(String(schoolId)),
      watchSeconds: { $add: [amount('watchSeconds'), dailyDelta] },
      [dailyReceipt]: { $max: [amount(dailyReceipt), session.seconds] },
    };
    if (clientPlatform) {
      dailySet[`platformSeconds.${clientPlatform}`] = { $add: [amount(`platformSeconds.${clientPlatform}`), dailyDelta] };
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(tutorialDayKey || ''))) {
      const tutorialPath = `tutorialWatchByDay.${tutorialDayKey}`;
      dailySet[tutorialPath] = { $add: [amount(tutorialPath), dailyDelta] };
    }
    const dailyUpdate = [{ $set: dailySet }];
    const dailyQuery = { userId, dayKey: session.dayKey };
    try { await Daily.updateOne(dailyQuery, dailyUpdate, { upsert: true }); }
    catch (error) { if (error?.code !== 11000) throw error; await Daily.updateOne(dailyQuery, dailyUpdate); }
  }
  return row;
}
