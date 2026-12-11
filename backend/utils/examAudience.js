import mongoose from 'mongoose';

export function normalizePlace(value) {
  return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Keep the first spelling of each place, ignoring case and extra spaces. */
export function uniquePlaceLabels(values) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(values) ? values : []) {
    const text = String(raw || '').trim().replace(/\s+/g, ' ');
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

export function audienceModeOf(exam) {
  const mode = String(exam?.audienceMode || '').trim().toLowerCase();
  if (mode === 'all' || mode === 'state' || mode === 'zone' || mode === 'schools') return mode;
  return exam?.isSchoolSpecific ? 'schools' : 'all';
}

function schoolObjectIds(values) {
  return (Array.isArray(values) ? values : [])
    .map((id) => {
      const value = id && typeof id === 'object' ? id._id || id.id : id;
      return value == null ? '' : String(value);
    })
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));
}

/**
 * Writes who should receive an exam.
 * A zone match uses the school's zone (`schoolDetails.area`) or its district.
 */
export function applyExamAudience(target, body = {}) {
  const requested = String(body.audienceMode || '').trim().toLowerCase();
  let mode = requested;
  if (!['all', 'state', 'zone', 'schools'].includes(mode)) {
    mode = body.isSchoolSpecific ? 'schools' : 'all';
  }

  const states = uniquePlaceLabels(body.targetStates);
  const zones = uniquePlaceLabels(body.targetZones);
  const schoolIds = schoolObjectIds(body.targetSchools);

  if (mode === 'state' && states.length === 0) {
    const error = new Error('Select at least one state');
    error.status = 400;
    throw error;
  }
  if (mode === 'zone' && zones.length === 0) {
    const error = new Error('Select at least one zone');
    error.status = 400;
    throw error;
  }
  if (mode === 'schools' && schoolIds.length === 0) {
    const error = new Error('Select at least one school');
    error.status = 400;
    throw error;
  }

  target.audienceMode = mode;
  target.isSchoolSpecific = mode !== 'all';
  target.targetStates = mode === 'state' ? states : [];
  target.targetZones = mode === 'zone' ? zones : [];
  target.targetSchools = mode === 'schools' ? schoolIds : [];
  if (mode === 'schools' && schoolIds.length) {
    target.schoolId = schoolIds[0];
  } else if (mode !== 'schools') {
    target.schoolId = undefined;
  }
  return target;
}

export function studentMatchesExamAudience(exam, { adminId, state, zone, district } = {}) {
  const mode = audienceModeOf(exam);
  if (mode === 'all') return true;
  if (mode === 'state') {
    const wanted = new Set((exam.targetStates || []).map(normalizePlace));
    const mine = normalizePlace(state);
    return Boolean(mine) && wanted.has(mine);
  }
  if (mode === 'zone') {
    const wanted = new Set((exam.targetZones || []).map(normalizePlace));
    const mine = [zone, district].map(normalizePlace).filter(Boolean);
    return mine.some((label) => wanted.has(label));
  }
  const admin = String(adminId || '');
  if (!admin) return false;
  const ids = (exam.targetSchools || []).map((id) => String(id?._id || id));
  const schoolId = String(exam.schoolId?._id || exam.schoolId || '');
  return ids.includes(admin) || Boolean(schoolId && schoolId === admin);
}
