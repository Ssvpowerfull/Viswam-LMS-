import OttQuotaResetRequest from '../models/OttQuotaResetRequest.js';
import School from '../models/School.js';
import Teacher from '../models/Teacher.js';
import {
  currentMonthKey,
  resetSchoolOttQuotaForMonth,
  getQuotaStatusForSchool,
} from './ottDownloadService.js';
import { resolveSchoolForAdminId } from './ottRestrictionService.js';

function serializeRequest(doc, extras = {}) {
  return {
    _id: doc._id?.toString(),
    schoolId: doc.schoolId?.toString(),
    schoolName: doc.schoolName || '',
    monthKey: doc.monthKey,
    status: doc.status,
    message: doc.message || '',
    requestedBy: doc.requestedBy?.toString(),
    requestedByRole: doc.requestedByRole,
    requestedByName: doc.requestedByName || '',
    requestedByEmail: doc.requestedByEmail || '',
    reviewedBy: doc.reviewedBy?.toString() || null,
    reviewedAt: doc.reviewedAt || null,
    reviewNote: doc.reviewNote || '',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...extras,
  };
}

export async function resolveSchoolForOttQuotaRequest({ adminId, teacherId }) {
  if (adminId) return resolveSchoolForAdminId(adminId);
  if (teacherId) {
    const teacher = await Teacher.findById(teacherId).select('adminId').lean();
    if (!teacher?.adminId) return null;
    return resolveSchoolForAdminId(teacher.adminId);
  }
  return null;
}

export async function createOttQuotaResetRequest({ school, user, role, message }) {
  const monthKey = currentMonthKey();
  const existing = await OttQuotaResetRequest.findOne({
    schoolId: school._id,
    status: 'pending',
  }).lean();
  if (existing) {
    const err = new Error('A quota reset request is already pending for your school.');
    err.status = 409;
    throw err;
  }

  const row = await OttQuotaResetRequest.create({
    schoolId: school._id,
    schoolName: school.name || '',
    monthKey,
    message: String(message || '').trim().slice(0, 500),
    requestedBy: user._id,
    requestedByRole: role,
    requestedByName: user.fullName || user.username || '',
    requestedByEmail: user.email || '',
    status: 'pending',
  });
  return serializeRequest(row.toObject());
}

export async function getPendingOttQuotaResetRequestForSchool(schoolId) {
  const row = await OttQuotaResetRequest.findOne({ schoolId, status: 'pending' })
    .sort({ createdAt: -1 })
    .lean();
  return row ? serializeRequest(row) : null;
}

export async function listOttQuotaResetRequests({ status } = {}) {
  const filter = {};
  if (status && status !== 'all') filter.status = status;
  const rows = await OttQuotaResetRequest.find(filter).sort({ createdAt: -1 }).limit(200).lean();
  return rows.map((r) => serializeRequest(r));
}

export async function approveOttQuotaResetRequest(requestId, reviewerId) {
  const row = await OttQuotaResetRequest.findById(requestId);
  if (!row) throw Object.assign(new Error('Request not found'), { status: 404 });
  if (row.status !== 'pending') {
    throw Object.assign(new Error('Request was already reviewed'), { status: 400 });
  }

  const school = await School.findById(row.schoolId).lean();
  if (!school) throw Object.assign(new Error('School not found'), { status: 404 });

  const reset = await resetSchoolOttQuotaForMonth(school._id, row.monthKey);
  row.status = 'approved';
  row.reviewedBy = reviewerId;
  row.reviewedAt = new Date();
  await row.save();

  const quota = await getQuotaStatusForSchool(school);
  return { request: serializeRequest(row.toObject()), reset, quota };
}

export async function rejectOttQuotaResetRequest(requestId, reviewerId, reviewNote) {
  const row = await OttQuotaResetRequest.findById(requestId);
  if (!row) throw Object.assign(new Error('Request not found'), { status: 404 });
  if (row.status !== 'pending') {
    throw Object.assign(new Error('Request was already reviewed'), { status: 400 });
  }

  row.status = 'rejected';
  row.reviewedBy = reviewerId;
  row.reviewedAt = new Date();
  row.reviewNote = String(reviewNote || '').trim().slice(0, 500);
  await row.save();
  return serializeRequest(row.toObject());
}
