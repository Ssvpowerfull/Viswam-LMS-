import mongoose from 'mongoose';
import Content from '../models/Content.js';
import OttDownload from '../models/OttDownload.js';
import User from '../models/User.js';
import { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB } from '../constants/ottDefaults.js';
import {
  assertSchoolOttAccess,
  mergeOttRestrictions,
} from './ottRestrictionService.js';

export { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB };
import {
  getOttRestrictionsForStudent,
  studentCanAccessOttContent,
  buildStudentOttContext,
  resolveSchoolForStudent,
} from '../utils/studentOttAccess.js';

const BYTES_PER_GB = 1024 * 1024 * 1024;

export function currentMonthKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function gbToBytes(gb) {
  const n = Number(gb);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n * BYTES_PER_GB);
}

export function bytesToGb(bytes) {
  return Number((Number(bytes) / BYTES_PER_GB).toFixed(3));
}

function defaultDelivery() {
  return { webStreaming: false, mobileDownloads: true };
}

export function getDeliveryPolicy(restrictions) {
  const r = restrictions || mergeOttRestrictions(null);
  return {
    ...defaultDelivery(),
    ...(r.delivery || {}),
  };
}

export function getQuotaLimits(restrictions) {
  const r = restrictions || mergeOttRestrictions(null);
  const limits = r.limits || {};
  return {
    schoolMonthlyDownloadGB:
      Number(
        limits.schoolMonthlyDownloadGB ??
          limits.monthlyBandwidthGB ??
          DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
      ) || DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
    defaultStudentMonthlyDownloadGB: Number(limits.defaultStudentMonthlyDownloadGB ?? 0) || 0,
    resetDayOfMonth: Math.min(28, Math.max(1, Number(limits.quotaResetDayOfMonth ?? 1) || 1)),
  };
}

export function getStudentOverrideGB(restrictions, userId) {
  const list = restrictions?.studentDownloadQuotas;
  if (!Array.isArray(list)) return null;
  const row = list.find((x) => String(x.userId) === String(userId));
  if (!row) return null;
  const gb = Number(row.monthlyDownloadGB);
  return Number.isFinite(gb) && gb > 0 ? gb : null;
}

export async function sumSchoolBytesThisMonth(schoolId, monthKey = currentMonthKey()) {
  const agg = await OttDownload.aggregate([
    { $match: { schoolId: new mongoose.Types.ObjectId(schoolId), monthKey } },
    { $group: { _id: null, total: { $sum: '$bytes' } } },
  ]);
  return agg[0]?.total || 0;
}

export async function sumStudentBytesThisMonth(userId, monthKey = currentMonthKey()) {
  const agg = await OttDownload.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), monthKey } },
    { $group: { _id: null, total: { $sum: '$bytes' } } },
  ]);
  return agg[0]?.total || 0;
}

/** School-wide quota meter (admin dashboard + super-admin OTT access). */
export async function getQuotaStatusForSchool(school) {
  const restrictions = mergeOttRestrictions(school);
  const schoolId = school?._id;
  const monthKey = currentMonthKey();
  const quota = getQuotaLimits(restrictions);
  const schoolCap = gbToBytes(quota.schoolMonthlyDownloadGB);
  const schoolUsed = schoolId ? await sumSchoolBytesThisMonth(schoolId, monthKey) : 0;

  return {
    monthKey,
    schoolMonthlyDownloadGB: quota.schoolMonthlyDownloadGB,
    defaultStudentMonthlyDownloadGB:
      quota.defaultStudentMonthlyDownloadGB > 0 ? quota.defaultStudentMonthlyDownloadGB : null,
    schoolBytesUsed: schoolUsed,
    schoolBytesCap: schoolCap,
    schoolBytesRemaining: Math.max(0, schoolCap - schoolUsed),
    studentBytesUsed: 0,
    studentBytesRemaining: null,
    downloadsEnabled: Boolean(restrictions.features?.downloads),
    canDownloadMore:
      Boolean(restrictions.features?.downloads) && schoolUsed < schoolCap,
  };
}

/** Super admin: zero this school's counted downloads for a calendar month. */
export async function resetSchoolOttQuotaForMonth(schoolId, monthKey = currentMonthKey()) {
  if (!mongoose.Types.ObjectId.isValid(schoolId)) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }
  const result = await OttDownload.deleteMany({
    schoolId: new mongoose.Types.ObjectId(schoolId),
    monthKey: String(monthKey),
  });
  return { monthKey, deletedCount: result.deletedCount || 0 };
}

export async function getQuotaStatusForStudent(student) {
  const restrictions = await getOttRestrictionsForStudent(student);
  const school = await resolveSchoolForStudent(student);
  const schoolId = school?._id;
  const userId = student._id;
  const monthKey = currentMonthKey();
  const quota = getQuotaLimits(restrictions);
  const schoolCap = gbToBytes(quota.schoolMonthlyDownloadGB);
  const overrideGb = getStudentOverrideGB(restrictions, userId);
  const studentCapGb =
    overrideGb ?? (quota.defaultStudentMonthlyDownloadGB > 0 ? quota.defaultStudentMonthlyDownloadGB : null);
  const studentCap = studentCapGb ? gbToBytes(studentCapGb) : null;

  const schoolUsed = schoolId ? await sumSchoolBytesThisMonth(schoolId, monthKey) : 0;
  const studentUsed = await sumStudentBytesThisMonth(userId, monthKey);

  return {
    monthKey,
    delivery: getDeliveryPolicy(restrictions),
    schoolMonthlyDownloadGB: quota.schoolMonthlyDownloadGB,
    studentMonthlyDownloadGB: studentCapGb,
    schoolBytesUsed: schoolUsed,
    studentBytesUsed: studentUsed,
    schoolBytesRemaining: Math.max(0, schoolCap - schoolUsed),
    studentBytesRemaining: studentCap != null ? Math.max(0, studentCap - studentUsed) : null,
    downloadsEnabled: Boolean(restrictions.features?.downloads),
    canDownloadMore:
      restrictions.features?.downloads &&
      schoolUsed < schoolCap &&
      (studentCap == null || studentUsed < studentCap),
  };
}

function estimateContentBytes(content) {
  const size = Number(content?.size);
  if (Number.isFinite(size) && size > 0) return size;
  return 250 * 1024 * 1024;
}

export async function assertCanDownloadContent(student, content) {
  const restrictions = await getOttRestrictionsForStudent(student);
  assertSchoolOttAccess(restrictions, 'download');
  const delivery = getDeliveryPolicy(restrictions);
  if (!delivery.mobileDownloads) {
    const err = new Error('Mobile downloads are disabled for your school.');
    err.status = 403;
    err.code = 'MOBILE_DOWNLOADS_DISABLED';
    throw err;
  }

  const status = await getQuotaStatusForStudent(student);
  const need = estimateContentBytes(content);

  if (!status.canDownloadMore) {
    const err = new Error('Monthly download quota exceeded. Quota resets next calendar month.');
    err.status = 403;
    err.code = 'QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  if (status.schoolBytesRemaining < need) {
    const err = new Error('Not enough school download quota remaining for this video.');
    err.status = 403;
    err.code = 'SCHOOL_QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  if (status.studentBytesRemaining != null && status.studentBytesRemaining < need) {
    const err = new Error('Not enough personal download quota remaining for this video.');
    err.status = 403;
    err.code = 'STUDENT_QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }

  return { restrictions, status, estimatedBytes: need };
}

export async function listStudentDownloads(userId) {
  const rows = await OttDownload.find({ userId })
    .sort({ createdAt: -1 })
    .lean();
  return rows;
}

export async function requestDownload(userId, contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw Object.assign(new Error('Invalid content id'), { status: 400 });
  }

  const student = await User.findById(userId).populate('assignedAdmin', 'schoolId board');
  if (!student || student.role !== 'student') {
    throw Object.assign(new Error('Student only'), { status: 403 });
  }

  const existing = await OttDownload.findOne({ userId, contentId }).lean();
  if (existing?.fileUrl) {
    return {
      alreadyDownloaded: true,
      download: existing,
      downloadUrl: existing.fileUrl,
      bytes: existing.bytes,
    };
  }

  const content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: true,
  })
    .populate('subject', 'name classNumber productCode')
    .lean();

  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }

  const { resolveStudentClassDoc } = await import('../utils/studentClassSubjects.js');
  const { resolveStudentSubjectIdsForLibrary } = await import('../utils/studentLibraryContents.js');
  const { resolveSubjectContentIdsMany } = await import('../utils/resolveSubjectContentIds.js');
  const { resolveStudentContentBoard } = await import('../utils/studentLibraryContents.js');
  const studentClassDoc = await resolveStudentClassDoc(student);
  const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(student, studentClassDoc);
  const boardUpper = resolveStudentContentBoard(
    student,
    student?.assignedAdmin?.board,
  );
  const contentSubjectIds = librarySubjectIds.length
    ? await resolveSubjectContentIdsMany(librarySubjectIds, { board: boardUpper })
    : [];

  const restrictions = await getOttRestrictionsForStudent(student);
  const ottCtx = await buildStudentOttContext(
    student,
    studentClassDoc,
    librarySubjectIds,
    contentSubjectIds,
  );
  if (!studentCanAccessOttContent(content, ottCtx, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  const { estimatedBytes } = await assertCanDownloadContent(student, content);
  const school = await resolveSchoolForStudent(student);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);

  return {
    alreadyDownloaded: false,
    downloadUrl: mapped.fileUrl,
    bytes: estimatedBytes,
    content: {
      _id: mapped._id,
      title: mapped.title,
      fileUrl: mapped.fileUrl,
      thumbnailUrl: mapped.thumbnailUrl,
      duration: mapped.duration,
      size: estimatedBytes,
    },
  };
}

export async function confirmDownload(userId, contentId, bytesFromClient) {
  const student = await User.findById(userId);
  if (!student) throw Object.assign(new Error('Student not found'), { status: 404 });

  const existing = await OttDownload.findOne({ userId, contentId });
  if (existing) {
    return { download: existing.toObject(), created: false };
  }

  const content = await Content.findById(contentId).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });

  await assertCanDownloadContent(student, content);

  const school = await resolveSchoolForStudent(student);
  const bytes = Math.max(
    Number(bytesFromClient) || 0,
    estimateContentBytes(content),
  );
  const monthKey = currentMonthKey();
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);

  const doc = await OttDownload.create({
    userId,
    schoolId: school._id,
    contentId,
    bytes,
    monthKey,
    title: mapped.title || 'Video',
    fileUrl: mapped.fileUrl,
    thumbnailUrl: mapped.thumbnailUrl || '',
    duration: mapped.duration || 0,
    locked: true,
  });

  await Content.updateOne({ _id: contentId }, { $inc: { downloadCount: 1 } });

  return { download: doc.toObject(), created: true };
}

export function stripOttStreamUrlsForClient(contents, client) {
  const c = String(client || 'web').toLowerCase();
  if (c === 'mobile' || c === 'app') {
    return contents;
  }
  return contents.map((row) => {
    if (row.contentChannel !== 'ott') return row;
    return {
      ...row,
      fileUrl: '',
      streamable: false,
      playbackDisabled: true,
      ottDelivery: 'mobile_download_only',
    };
  });
}

export function assertWebOttStreamingDisabled(restrictions) {
  const delivery = getDeliveryPolicy(restrictions);
  if (delivery.webStreaming === false) {
    const err = new Error('Viswam OTT streaming is only available in the mobile app (offline downloads).');
    err.status = 403;
    err.code = 'WEB_STREAMING_DISABLED';
    throw err;
  }
}
