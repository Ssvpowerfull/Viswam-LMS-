import DailyDose from '../models/DailyDose.js';
import {
  parseQuestionDailyDoseCsv,
  parseWordDailyDoseCsv,
} from './dailyDoseCsvImport.js';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const SLOT_MS = 24 * 60 * 60 * 1000;
/** Schools see Daily Dose on India calendar dates. */
const DOSE_TZ = 'Asia/Kolkata';
const DOSE_TZ_OFFSET = '+05:30';
/** Today plus the following days that can be uploaded ahead of time. */
export const DAILY_DOSE_ADVANCE_DAYS = 15;

export function normalizePublishDate(input) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!DATE_KEY_RE.test(raw)) return null;
  return raw;
}

export function todayDateKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Calendar day in India (YYYY-MM-DD), which is when a dose goes live. */
export function doseDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DOSE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addDoseDays(dateKey, days) {
  const start = new Date(`${dateKey}T00:00:00${DOSE_TZ_OFFSET}`);
  return doseDateKey(new Date(start.getTime() + days * SLOT_MS));
}

export function doseSlotBounds(dateKey) {
  const slotStartsAt = new Date(`${dateKey}T00:00:00${DOSE_TZ_OFFSET}`);
  if (Number.isNaN(slotStartsAt.getTime())) {
    throw new Error('Publish date must be YYYY-MM-DD');
  }
  return { slotStartsAt, slotEndsAt: slotEndsAtFromStart(slotStartsAt) };
}

/** Today through the next 14 days (15 dates). Earlier dates stay editable only as today. */
export function assertSchedulableDoseDate(input, now = new Date()) {
  const dateKey = normalizePublishDate(input);
  if (!dateKey) throw new Error('Publish date must be YYYY-MM-DD');
  const today = doseDateKey(now);
  const last = addDoseDays(today, DAILY_DOSE_ADVANCE_DAYS - 1);
  if (dateKey < today) throw new Error('Publish date cannot be in the past');
  if (dateKey > last) {
    throw new Error('You can schedule Daily Dose up to 15 days in advance');
  }
  return dateKey;
}

function sanitizeDetailFields(fields) {
  if (!Array.isArray(fields)) return [];
  return fields
    .map((row) => ({
      label: String(row?.label || '').trim(),
      details: String(row?.details || '').trim(),
    }))
    .filter((row) => row.label);
}

function slotEndsAtFromStart(start) {
  return new Date(start.getTime() + SLOT_MS);
}

function toPublicEntry(doc, { includeAnswer = false } = {}) {
  if (!doc) return null;
  const row = doc.toObject ? doc.toObject() : doc;
  const slotStartsAt = row.slotStartsAt ? new Date(row.slotStartsAt) : null;
  const slotEndsAt = row.slotEndsAt ? new Date(row.slotEndsAt) : null;
  const now = Date.now();
  const secondsUntilNext =
    slotEndsAt && slotEndsAt.getTime() > now
      ? Math.max(0, Math.ceil((slotEndsAt.getTime() - now) / 1000))
      : 0;

  return {
    id: String(row._id),
    type: row.type,
    publishDate: row.publishDate || (slotStartsAt ? todayDateKey(slotStartsAt) : ''),
    heading: row.heading || '',
    word: row.word || '',
    detailFields: row.detailFields || [],
    question: row.question || '',
    answer: includeAnswer ? row.answer || '' : undefined,
    thinkSeconds: row.thinkSeconds ?? 30,
    isActive: row.isActive !== false,
    queueOrder: row.queueOrder ?? 0,
    slotStartsAt: slotStartsAt?.toISOString() || null,
    slotEndsAt: slotEndsAt?.toISOString() || null,
    secondsUntilNext,
    updatedAt: row.updatedAt,
  };
}

async function getLatestSlotEnd(type) {
  const rows = await DailyDose.find({ type, isActive: { $ne: false } })
    .sort({ slotEndsAt: -1 })
    .limit(1)
    .lean();
  if (!rows[0]?.slotEndsAt) return null;
  return new Date(rows[0].slotEndsAt);
}

/** Schedule the next 24h window after the last queued slot (or from now). */
export async function getNextSlotStart(type) {
  const now = new Date();
  const lastEnd = await getLatestSlotEnd(type);
  if (!lastEnd || lastEnd.getTime() <= now.getTime()) {
    return now;
  }
  return lastEnd;
}

async function openDoseDates(type, count, reserved = new Set(), now = new Date()) {
  const today = doseDateKey(now);
  const last = addDoseDays(today, DAILY_DOSE_ADVANCE_DAYS - 1);
  const existing = await DailyDose.find({
    type,
    publishDate: { $gte: today, $lte: last },
  })
    .select('publishDate')
    .lean();
  const taken = new Set(existing.map((row) => row.publishDate));
  for (const dateKey of reserved) taken.add(dateKey);
  const open = [];
  for (let i = 0; i < DAILY_DOSE_ADVANCE_DAYS && open.length < count; i += 1) {
    const dateKey = addDoseDays(today, i);
    if (!taken.has(dateKey)) open.push(dateKey);
  }
  if (open.length < count) {
    throw new Error(
      `Only ${open.length} open day${open.length === 1 ? '' : 's'} left in the next 15 days`,
    );
  }
  return open;
}

function applyEntryFields(target, type, payload) {
  if (type === 'word') {
    target.heading = String(payload.heading || '').trim();
    target.word = String(payload.word || '').trim();
    target.detailFields = sanitizeDetailFields(payload.detailFields);
    target.question = '';
    target.answer = '';
  } else {
    const think = Number(payload.thinkSeconds);
    target.heading = '';
    target.word = '';
    target.detailFields = [];
    target.question = String(payload.question || '').trim();
    target.answer = String(payload.answer || '').trim();
    target.thinkSeconds = Number.isFinite(think) ? Math.min(300, Math.max(5, Math.round(think))) : 30;
  }
  target.isActive = payload.isActive !== false;
}

async function saveScheduledEntry({
  existing,
  type,
  publishDate,
  queueOrder,
  userId,
  ...payload
}) {
  const dateKey = assertSchedulableDoseDate(publishDate);
  const { slotStartsAt, slotEndsAt } = doseSlotBounds(dateKey);
  const doc = existing || new DailyDose({ type, createdBy: userId || undefined });
  doc.type = type;
  doc.publishDate = dateKey;
  doc.slotStartsAt = slotStartsAt;
  doc.slotEndsAt = slotEndsAt;
  doc.queueOrder = queueOrder ?? doc.queueOrder ?? 0;
  doc.updatedBy = userId || undefined;
  applyEntryFields(doc, type, payload);
  await doc.save();
  return toPublicEntry(doc, { includeAnswer: true });
}

async function createScheduledEntry({
  type,
  slotStartsAt,
  slotEndsAt,
  queueOrder,
  userId,
  publishDate,
  heading,
  word,
  detailFields,
  question,
  answer,
  thinkSeconds,
  isActive = true,
}) {
  const base = {
    type,
    publishDate: publishDate || doseDateKey(slotStartsAt),
    slotStartsAt,
    slotEndsAt,
    queueOrder: queueOrder ?? 0,
    isActive: isActive !== false,
    createdBy: userId || undefined,
    updatedBy: userId || undefined,
  };

  if (type === 'word') {
    Object.assign(base, {
      heading: String(heading || '').trim(),
      word: String(word || '').trim(),
      detailFields: sanitizeDetailFields(detailFields),
      question: '',
      answer: '',
    });
  } else {
    const think = Number(thinkSeconds);
    Object.assign(base, {
      heading: '',
      word: '',
      detailFields: [],
      question: String(question || '').trim(),
      answer: String(answer || '').trim(),
      thinkSeconds: Number.isFinite(think) ? Math.min(300, Math.max(5, Math.round(think))) : 30,
    });
  }

  const created = await DailyDose.create(base);
  return toPublicEntry(created);
}

export async function listDailyDoseEntries({ type, from, to, limit = 60 } = {}) {
  const query = {};
  if (type === 'word' || type === 'question') query.type = type;
  if (from || to) {
    query.publishDate = {};
    if (from) query.publishDate.$gte = from;
    if (to) query.publishDate.$lte = to;
  }
  const rows = await DailyDose.find(query)
    .sort({ slotStartsAt: -1, publishDate: -1 })
    .limit(Math.min(Number(limit) || 60, 200))
    .lean();
  return rows.map((r) => toPublicEntry(r, { includeAnswer: true }));
}

export async function getDailyDoseEntry(id) {
  const row = await DailyDose.findById(id).lean();
  return toPublicEntry(row, { includeAnswer: true });
}

export async function upsertDailyDoseEntry(payload, userId) {
  const type = payload?.type === 'question' ? 'question' : 'word';
  const id = payload?.id;
  const publishDate = assertSchedulableDoseDate(payload?.publishDate || doseDateKey());

  if (type === 'word' && !String(payload?.word || '').trim()) {
    throw new Error('Word is required');
  }
  if (type === 'question') {
    if (!String(payload?.question || '').trim() || !String(payload?.answer || '').trim()) {
      throw new Error('Question and answer are required');
    }
  }

  let existing = null;
  if (id) {
    existing = await DailyDose.findById(id);
    if (!existing) return null;
  } else {
    existing = await DailyDose.findOne({ type, publishDate });
  }

  return saveScheduledEntry({
    existing,
    type,
    publishDate,
    queueOrder: existing?.queueOrder ?? 0,
    userId,
    heading: payload?.heading,
    word: payload?.word,
    detailFields: payload?.detailFields,
    question: payload?.question,
    answer: payload?.answer,
    thinkSeconds: payload?.thinkSeconds,
    isActive: payload?.isActive,
  });
}

export async function importDailyDoseCsv({ type, buffer, originalName, userId }) {
  const rows =
    type === 'question'
      ? parseQuestionDailyDoseCsv(buffer, originalName)
      : parseWordDailyDoseCsv(buffer, originalName);

  if (!rows.length) {
    throw new Error('No valid rows found in CSV');
  }
  if (rows.length > DAILY_DOSE_ADVANCE_DAYS) {
    throw new Error('You can schedule Daily Dose up to 15 days in advance');
  }

  const dated = [];
  const undated = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row.publishDate) {
      undated.push(row);
      continue;
    }
    const dateKey = assertSchedulableDoseDate(row.publishDate);
    if (seen.has(dateKey)) throw new Error(`More than one row is scheduled for ${dateKey}`);
    seen.add(dateKey);
    dated.push({ ...row, publishDate: dateKey });
  }

  const openDates = undated.length ? await openDoseDates(type, undated.length, seen) : [];
  const planned = [
    ...dated,
    ...undated.map((row, index) => ({ ...row, publishDate: openDates[index] })),
  ];

  const created = [];
  for (let i = 0; i < planned.length; i += 1) {
    const row = planned[i];
    const existing = await DailyDose.findOne({ type, publishDate: row.publishDate });
    created.push(
      await saveScheduledEntry({
        existing,
        type,
        publishDate: row.publishDate,
        queueOrder: i,
        userId,
        ...row,
      }),
    );
  }
  return created;
}

export async function deleteDailyDoseEntry(id) {
  const row = await DailyDose.findByIdAndDelete(id);
  return toPublicEntry(row, { includeAnswer: true });
}

async function findCurrentEntry(type, now = new Date()) {
  const active = await DailyDose.findOne({
    type,
    isActive: { $ne: false },
    slotStartsAt: { $lte: now },
    slotEndsAt: { $gt: now },
  })
    .sort({ slotStartsAt: -1 })
    .lean();

  if (active) return active;

  const publishDate = doseDateKey(now);
  return DailyDose.findOne({
    type,
    isActive: { $ne: false },
    publishDate,
    $or: [{ slotStartsAt: { $exists: false } }, { slotStartsAt: null }],
  }).lean();
}

/** Active word + question for the current 24h window. */
export async function getTodayDailyDose({ includeAnswers = false, type } = {}) {
  const now = new Date();
  const types = type === 'word' || type === 'question' ? [type] : ['word', 'question'];

  const result = {
    publishDate: doseDateKey(now),
    word: null,
    question: null,
    secondsUntilNext: 0,
    nextRotationAt: null,
  };

  for (const t of types) {
    const row = await findCurrentEntry(t, now);
    if (!row) continue;
    const publicRow = toPublicEntry(row, { includeAnswer: includeAnswers });
    if (t === 'word') result.word = publicRow;
    if (t === 'question') result.question = publicRow;
    if (publicRow?.secondsUntilNext) {
      result.secondsUntilNext = Math.max(result.secondsUntilNext, publicRow.secondsUntilNext);
      result.nextRotationAt = publicRow.slotEndsAt;
    }
  }

  return result;
}
