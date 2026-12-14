import mongoose from 'mongoose';
import Content from '../models/Content.js';
import OttDownload from '../models/OttDownload.js';
import OttDownloadTransfer from '../models/OttDownloadTransfer.js';
import User from '../models/User.js';
import { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB } from '../constants/ottDefaults.js';
import {
  assertSchoolOttAccess,
  getOttRestrictionsForAdmin,
  mergeOttRestrictions,
  resolveSchoolForAdminId,
} from './ottRestrictionService.js';
import Teacher from '../models/Teacher.js';
import {
  normalizeOttDeliveryMode,
  ottModeAllowsDownload,
  ottModeAllowsStream,
} from '../constants/ottDelivery.js';
import {
  assertOttDownloadUrlReady,
  resolveOttContentBytes,
  toClientOttDownloadUrl,
  buildAuthenticatedOttDownloadServePath,
} from './ottDeliveryUrls.js';

export { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB };
import {
  getOttRestrictionsForStudent,
  studentCanAccessOttContent,
  buildStudentOttContext,
  resolveSchoolForStudent,
} from '../utils/studentOttAccess.js';

const BYTES_PER_GB = 1024 * 1024 * 1024;

/** Backfill downloadUrl + streamVideoId on OTT content before delivery. */
async function ensureOttContentDualAssets(content) {
  const { ensureOttContentFullyProvisioned } = await import('./ottVideoProvisionService.js');
  const { content: ready } = await ensureOttContentFullyProvisioned(content);
  return ready;
}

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
  const mode = normalizeOttDeliveryMode(r.mode);
  const streamingEnabled =
    r.streamingEnabled !== false && ottModeAllowsStream(mode);
  const downloadsEnabled =
    r.downloadsEnabled !== false && ottModeAllowsDownload(mode);
  return {
    ...defaultDelivery(),
    mode,
    streamingEnabled,
    downloadsEnabled,
    maxVideoViews: r.maxVideoViews ?? null,
    webStreaming: streamingEnabled,
    mobileDownloads: downloadsEnabled,
    screenProtectionEnabled: r.features?.screenProtection !== false,
  };
}

/**
 * Reject GB limits that getQuotaLimits would silently reinterpret (0 → default, negative kept) (HUI-008).
 * School limits must be > 0; the per-student default may be 0, meaning "no per-student limit".
 * Returns an error message, or null when the limits are acceptable.
 */
export function validateOttQuotaLimits(limits) {
  if (!limits || typeof limits !== 'object') return null;
  for (const key of ['schoolMonthlyDownloadGB', 'monthlyBandwidthGB']) {
    if (limits[key] === undefined || limits[key] === null || limits[key] === '') continue;
    const n = Number(limits[key]);
    if (!Number.isFinite(n) || n <= 0) return `${key} must be a number greater than 0`;
  }
  const student = limits.defaultStudentMonthlyDownloadGB;
  if (student !== undefined && student !== null && student !== '') {
    const n = Number(student);
    if (!Number.isFinite(n) || n < 0) return 'defaultStudentMonthlyDownloadGB must be 0 or more';
  }
  const resetDay = limits.quotaResetDayOfMonth;
  if (resetDay !== undefined && resetDay !== null && resetDay !== '') {
    const n = Number(resetDay);
    // getQuotaLimits would otherwise clamp it silently
    if (!Number.isInteger(n) || n < 1 || n > 28) return 'quotaResetDayOfMonth must be a whole number from 1 to 28';
  }
  return null;
}

/**
 * Per-student monthly download overrides. getStudentOverrideGB ignores rows that are not > 0, so a bad row
 * would silently fall back to the school default; refuse it instead. Returns an error message or null.
 */
export function validateStudentDownloadQuotas(list) {
  if (list === undefined || list === null) return null;
  if (!Array.isArray(list)) return 'studentDownloadQuotas must be a list';
  const seen = new Set();
  for (const [i, row] of list.entries()) {
    const userId = String(row?.userId ?? '').trim();
    if (!userId) return `studentDownloadQuotas[${i}] needs a userId`;
    if (seen.has(userId)) return `studentDownloadQuotas has more than one row for user ${userId}`;
    seen.add(userId);
    const gb = Number(row.monthlyDownloadGB);
    if (row.monthlyDownloadGB === '' || row.monthlyDownloadGB === null || !Number.isFinite(gb) || gb <= 0) {
      return `studentDownloadQuotas[${i}].monthlyDownloadGB must be a number greater than 0`;
    }
  }
  return null;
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

/** Monthly GB cap for one user (students may have per-user overrides). */
export function resolveUserMonthlyDownloadGB(restrictions, userId, { isStudent = false } = {}) {
  const quota = getQuotaLimits(restrictions);
  const override = getStudentOverrideGB(restrictions, userId);
  if (override !== null) return override;
  if (isStudent && quota.defaultStudentMonthlyDownloadGB > 0) {
    return quota.defaultStudentMonthlyDownloadGB;
  }
  return quota.schoolMonthlyDownloadGB;
}

async function buildPerUserQuotaStatus(restrictions, userId, { isStudent = false } = {}) {
  const monthKey = currentMonthKey();
  const userGB = resolveUserMonthlyDownloadGB(restrictions, userId, { isStudent });
  const userCap = gbToBytes(userGB);
  const userUsed = userId ? await sumStudentBytesThisMonth(userId, monthKey) : 0;

  const delivery = getDeliveryPolicy(restrictions);
  const downloadsAllowed = delivery.downloadsEnabled;
  return {
    monthKey,
    delivery,
    ottMode: delivery.mode,
    streamingEnabled: delivery.streamingEnabled,
    downloadsEnabled: downloadsAllowed,
    screenProtectionEnabled: delivery.screenProtectionEnabled,
    maxVideoViews: delivery.maxVideoViews,
    schoolMonthlyDownloadGB: userGB,
    userMonthlyDownloadGB: userGB,
    studentMonthlyDownloadGB: isStudent ? userGB : null,
    schoolBytesUsed: userUsed,
    schoolBytesCap: userCap,
    schoolBytesRemaining: Math.max(0, userCap - userUsed),
    studentBytesUsed: userUsed,
    studentBytesRemaining: Math.max(0, userCap - userUsed),
    canDownloadMore: downloadsAllowed && userUsed < userCap,
  };
}

// HUI-103: quota = bytes actually delivered this month (OttDownloadTransfer), not entitlement rows.
export async function sumSchoolBytesThisMonth(schoolId, monthKey = currentMonthKey()) {
  const agg = await OttDownloadTransfer.aggregate([
    { $match: { schoolId: new mongoose.Types.ObjectId(schoolId), monthKey } },
    { $group: { _id: null, total: { $sum: '$bytes' } } },
  ]);
  return agg[0]?.total || 0;
}

export async function sumStudentBytesThisMonth(userId, monthKey = currentMonthKey()) {
  const agg = await OttDownloadTransfer.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), monthKey } },
    { $group: { _id: null, total: { $sum: '$bytes' } } },
  ]);
  return agg[0]?.total || 0;
}

/** Super-admin school overview — per-user limit + aggregate usage across all users. */
export async function getQuotaStatusForSchool(school, monthKey = currentMonthKey()) {
  const restrictions = mergeOttRestrictions(school);
  const schoolId = school?._id;
  const quota = getQuotaLimits(restrictions);
  const perUserGB = quota.schoolMonthlyDownloadGB;
  const perUserCap = gbToBytes(perUserGB);
  const schoolAggregateUsed = schoolId ? await sumSchoolBytesThisMonth(schoolId, monthKey) : 0;

  let peakUserBytes = 0;
  let activeDownloadUsers = 0;
  if (schoolId && mongoose.Types.ObjectId.isValid(String(schoolId))) {
    const userAgg = await OttDownloadTransfer.aggregate([
      { $match: { schoolId: new mongoose.Types.ObjectId(String(schoolId)), monthKey } },
      { $group: { _id: '$userId', bytes: { $sum: '$bytes' } } },
      {
        $group: {
          _id: null,
          activeUsers: { $sum: 1 },
          peakUserBytes: { $max: '$bytes' },
        },
      },
    ]);
    peakUserBytes = userAgg[0]?.peakUserBytes || 0;
    activeDownloadUsers = userAgg[0]?.activeUsers || 0;
  }

  const peakQuotaUsedPercent =
    perUserCap > 0 ? Math.min(100, Math.round((peakUserBytes / perUserCap) * 100)) : 0;

  const delivery = getDeliveryPolicy(restrictions);
  return {
    monthKey,
    ottMode: delivery.mode,
    streamingEnabled: delivery.streamingEnabled,
    schoolMonthlyDownloadGB: perUserGB,
    userMonthlyDownloadGB: perUserGB,
    perUserMonthlyDownloadGB: perUserGB,
    defaultStudentMonthlyDownloadGB:
      quota.defaultStudentMonthlyDownloadGB > 0 ? quota.defaultStudentMonthlyDownloadGB : null,
    schoolAggregateBytesUsed: schoolAggregateUsed,
    schoolBytesUsed: schoolAggregateUsed,
    schoolBytesCap: null,
    schoolBytesRemaining: null,
    studentBytesUsed: 0,
    studentBytesRemaining: null,
    peakUserBytesUsed: peakUserBytes,
    activeDownloadUsers,
    peakQuotaUsedPercent,
    downloadsEnabled: delivery.downloadsEnabled,
    screenProtectionEnabled: delivery.screenProtectionEnabled,
    canDownloadMore: delivery.downloadsEnabled,
  };
}

/**
 * Super admin: zero this school's counted downloads for a calendar month. HUI-103: clears the monthly ledger
 * only — students keep their offline downloads (entitlements), which a reset used to delete.
 */
export async function resetSchoolOttQuotaForMonth(schoolId, monthKey = currentMonthKey()) {
  if (!mongoose.Types.ObjectId.isValid(schoolId)) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }
  const result = await OttDownloadTransfer.deleteMany({
    schoolId: new mongoose.Types.ObjectId(schoolId),
    monthKey: String(monthKey),
  });
  return { monthKey, deletedCount: result.deletedCount || 0 };
}

export async function getQuotaStatusForStudent(student) {
  const restrictions = await getOttRestrictionsForStudent(student);
  return buildPerUserQuotaStatus(restrictions, student._id, { isStudent: true });
}

function estimateContentBytes(content) {
  const size = Math.max(0, Number(content?.size) || 0, Number(content?.fileSizeBytes) || 0);
  return Number.isFinite(size) ? Math.floor(size) : 0;
}

/** Bytes to count against quota: prefer metadata / client report; probe CDN only as last resort. */
async function resolveCountedDownloadBytes(content, bytesFromClient) {
  const client = Math.max(0, Math.floor(Number(bytesFromClient) || 0));
  const meta = estimateContentBytes(content);
  if (meta > 0) return Math.max(client, meta);
  if (client > 0) return client;
  const probed = await resolveOttContentBytes(content);
  return Math.max(0, Math.floor(Number(probed) || 0));
}

async function resolveNeededDownloadBytes(content) {
  const meta = estimateContentBytes(content);
  if (meta > 0) return meta;
  return Math.max(0, Math.floor(Number(await resolveOttContentBytes(content)) || 0));
}

/**
 * Create the login-linked OttDownload row as soon as download is authorized.
 * Quota follows userId (not device); confirm* stays idempotent for older clients.
 */
async function createOttDownloadEntitlement({
  userId,
  schoolId,
  contentId,
  bytes,
  mapped,
}) {
  const counted = Math.max(0, Math.floor(Number(bytes) || 0));
  if (counted <= 0) {
    throw Object.assign(new Error('Could not determine download size for quota tracking'), {
      status: 400,
      code: 'UNKNOWN_DOWNLOAD_SIZE',
    });
  }
  const monthKey = currentMonthKey();
  try {
    const doc = await OttDownload.create({
      userId,
      schoolId,
      contentId,
      bytes: counted,
      monthKey,
      title: mapped?.title || 'Video',
      fileUrl: mapped?.fileUrl || '',
      thumbnailUrl: mapped?.thumbnailUrl || '',
      subtitleUrl: mapped?.subtitleUrl || '',
      subtitleLanguage: mapped?.subtitleLanguage || 'en',
      duration: mapped?.duration || 0,
      locked: true,
    });
    await Content.updateOne({ _id: contentId }, { $inc: { downloadCount: 1 } });
    return { download: doc.toObject(), created: true };
  } catch (err) {
    if (err?.code === 11000) {
      const existing = await OttDownload.findOne({ userId, contentId }).lean();
      if (existing) {
        if (counted > (existing.bytes || 0)) {
          await OttDownload.updateOne({ _id: existing._id }, { $set: { bytes: counted } });
          return { download: { ...existing, bytes: counted }, created: false };
        }
        return { download: existing, created: false };
      }
    }
    throw err;
  }
}

/**
 * The file route must honour what the request route enforced (S-2): downloads switched on for the school
 * now, and a download granted to this user by request*Download (which is where the quota is checked).
 */
export async function assertOttServeAllowed(userId, contentId, restrictions) {
  assertSchoolOttAccess(restrictions, 'download');
  if (!getDeliveryPolicy(restrictions).mobileDownloads) {
    throw Object.assign(new Error('Downloads are disabled for your school.'), {
      status: 403,
      code: 'MOBILE_DOWNLOADS_DISABLED',
    });
  }
  if (!(await OttDownload.exists({ userId, contentId }))) {
    throw Object.assign(new Error('Request this download in the app first.'), {
      status: 403,
      code: 'DOWNLOAD_NOT_REQUESTED',
    });
  }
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
  const need = await resolveNeededDownloadBytes(content);

  if (!status.canDownloadMore) {
    const err = new Error('Your monthly download quota is used. Quota resets next calendar month.');
    err.status = 403;
    err.code = 'QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  if (need > 0 && status.schoolBytesRemaining < need) {
    const err = new Error('Not enough monthly download quota remaining for this video.');
    err.status = 403;
    err.code = 'USER_QUOTA_EXCEEDED';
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

/** School admin — personal monthly quota (each user gets their own GB cap). */
export async function getQuotaStatusForAdmin(adminId) {
  const restrictions = await getOttRestrictionsForAdmin(adminId);
  const base = await buildPerUserQuotaStatus(restrictions, adminId);
  return {
    ...base,
    adminBytesUsed: base.schoolBytesUsed,
  };
}

export async function assertCanDownloadContentForAdmin(adminId, content) {
  const { getOttRestrictionsForAdmin } = await import('./ottRestrictionService.js');
  const restrictions = await getOttRestrictionsForAdmin(adminId);
  assertSchoolOttAccess(restrictions, 'download');
  const delivery = getDeliveryPolicy(restrictions);
  if (!delivery.mobileDownloads) {
    const err = new Error('Downloads are disabled for your school. Contact your super admin.');
    err.status = 403;
    err.code = 'MOBILE_DOWNLOADS_DISABLED';
    throw err;
  }

  const status = await getQuotaStatusForAdmin(adminId);
  const need = await resolveNeededDownloadBytes(content);

  if (!status.canDownloadMore) {
    const err = new Error(
      'Your monthly download quota is used. Quota resets next calendar month.',
    );
    err.status = 403;
    err.code = 'QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  if (need > 0 && status.schoolBytesRemaining < need) {
    const err = new Error('Not enough monthly download quota remaining for this video.');
    err.status = 403;
    err.code = 'USER_QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  return { restrictions, status, estimatedBytes: need };
}

export async function listAdminDownloads(adminId) {
  return OttDownload.find({ userId: adminId }).sort({ createdAt: -1 }).lean();
}

export async function requestAdminDownload(adminId, contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw Object.assign(new Error('Invalid content id'), { status: 400 });
  }

  const { normalizeProductCode } = await import('../constants/products.js');
  const admin = await User.findById(adminId).select('role').lean();
  if (!admin || admin.role !== 'admin') {
    throw Object.assign(new Error('Admin only'), { status: 403 });
  }

  const { resolveProductCodesForAdmin } = await import('./productLicenseService.js');
  const productCodes = new Set(await resolveProductCodesForAdmin(adminId));
  if (productCodes.size === 0) {
    throw Object.assign(
      new Error('No products assigned to this school. Contact Super Admin.'),
      { status: 403 },
    );
  }

  const { assertAdminCanUseOtt } = await import('./ottRestrictionService.js');
  await assertAdminCanUseOtt(adminId, 'download');

  const existing = await OttDownload.findOne({ userId: adminId, contentId }).lean();
  if (existing) {
    await assertCanDownloadContentForAdmin(adminId, { size: existing.bytes });
    return {
      alreadyDownloaded: true,
      download: existing,
      downloadUrl: buildAuthenticatedOttDownloadServePath('admin', contentId),
      subtitleUrl: existing.subtitleUrl || null,
      subtitleLanguage: existing.subtitleLanguage || 'en',
      bytes: existing.bytes,
      title: existing.title || 'Video',
    };
  }

  let content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  }).lean();

  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }

  content = await ensureOttContentDualAssets(content);

  const restrictions = await getOttRestrictionsForAdmin(adminId);
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  const { matchesSchoolContentAccess } = await import('../utils/studentOttAccess.js');
  if (!matchesSchoolContentAccess(mapped, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  const contentProduct = normalizeProductCode(content.productCode);
  if (contentProduct && !productCodes.has(contentProduct)) {
    throw Object.assign(new Error('Video not available for your school products'), {
      status: 403,
    });
  }

  const hasStream = Boolean(String(content.streamVideoId || '').trim());
  const rawUrl = String(content.fileUrl || '');
  if ((!rawUrl || rawUrl.includes('youtube.com') || rawUrl.includes('youtu.be')) && !hasStream) {
    throw Object.assign(new Error('No downloadable file for this video'), { status: 400 });
  }

  const bytes = await resolveOttContentBytes(mapped);
  if (!bytes && !hasStream) {
    throw Object.assign(
      new Error(
        'Video file is missing on the server. Re-upload it in Super Admin → Viswam OTT Studio.',
      ),
      { status: 404, code: 'FILE_NOT_FOUND' },
    );
  }

  await assertCanDownloadContentForAdmin(adminId, { ...content, size: bytes });

  assertOttDownloadUrlReady(mapped);
  const downloadUrl = buildAuthenticatedOttDownloadServePath('admin', contentId);

  const school = await resolveSchoolForAdminId(adminId);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  await createOttDownloadEntitlement({
    userId: adminId,
    schoolId: school._id,
    contentId,
    bytes,
    mapped,
  });

  return {
    alreadyDownloaded: false,
    downloadUrl,
    subtitleUrl: mapped.subtitleUrl || null,
    subtitleLanguage: mapped.subtitleLanguage || 'en',
    bytes,
    title: mapped.title || 'Video',
  };
}

export async function confirmAdminDownload(adminId, contentId, bytesFromClient) {
  const admin = await User.findById(adminId);
  if (!admin || admin.role !== 'admin') {
    throw Object.assign(new Error('Admin only'), { status: 403 });
  }

  const existing = await OttDownload.findOne({ userId: adminId, contentId });
  if (existing) {
    const bump = Math.max(0, Math.floor(Number(bytesFromClient) || 0));
    if (bump > (existing.bytes || 0)) {
      await OttDownload.updateOne({ _id: existing._id }, { $set: { bytes: bump } });
      return { download: { ...existing.toObject(), bytes: bump }, created: false };
    }
    return { download: existing.toObject(), created: false };
  }

  const content = await Content.findById(contentId).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });

  const school = await resolveSchoolForAdminId(adminId);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  // No quota re-check: request already reserved usage; offline backfill must still count.
  const bytes = await resolveCountedDownloadBytes(content, bytesFromClient);
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  return createOttDownloadEntitlement({
    userId: adminId,
    schoolId: school._id,
    contentId,
    bytes,
    mapped,
  });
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
  if (existing) {
    // HUI-103: a re-download is a new download — it must fit this month's quota.
    await assertCanDownloadContent(student, { size: existing.bytes });
    return {
      alreadyDownloaded: true,
      download: existing,
      downloadUrl: buildAuthenticatedOttDownloadServePath('student', contentId),
      subtitleUrl: existing.subtitleUrl || null,
      subtitleLanguage: existing.subtitleLanguage || 'en',
      bytes: existing.bytes,
      title: existing.title || 'Video',
    };
  }

  let content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: true,
  })
    .populate('subject', 'name classNumber productCode')
    .lean();

  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }

  content = await ensureOttContentDualAssets(content);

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

  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  const actualBytes = await resolveOttContentBytes(mapped);
  const hasStream = Boolean(String(mapped.streamVideoId || content.streamVideoId || '').trim());
  if (!actualBytes && !hasStream) {
    throw Object.assign(
      new Error(
        'Video file is missing on the server. Re-upload it in Super Admin → Viswam OTT Studio.',
      ),
      { status: 404, code: 'FILE_NOT_FOUND' },
    );
  }

  const { estimatedBytes } = await assertCanDownloadContent(student, {
    ...content,
    size: actualBytes,
  });
  const school = await resolveSchoolForStudent(student);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  assertOttDownloadUrlReady(mapped);
  const downloadUrl = buildAuthenticatedOttDownloadServePath('student', contentId);

  await createOttDownloadEntitlement({
    userId,
    schoolId: school._id,
    contentId,
    bytes: actualBytes || estimatedBytes,
    mapped,
  });

  return {
    alreadyDownloaded: false,
    downloadUrl,
    subtitleUrl: mapped.subtitleUrl || null,
    subtitleLanguage: mapped.subtitleLanguage || 'en',
    bytes: actualBytes || estimatedBytes,
    title: mapped.title || 'Video',
    content: {
      _id: mapped._id,
      title: mapped.title || 'Video',
      fileUrl: downloadUrl,
      thumbnailUrl: mapped.thumbnailUrl,
      duration: mapped.duration,
      size: estimatedBytes,
      streamVideoId: mapped.streamVideoId || '',
    },
  };
}

export async function confirmDownload(userId, contentId, bytesFromClient) {
  const student = await User.findById(userId);
  if (!student) throw Object.assign(new Error('Student not found'), { status: 404 });

  const existing = await OttDownload.findOne({ userId, contentId });
  if (existing) {
    const bump = Math.max(0, Math.floor(Number(bytesFromClient) || 0));
    if (bump > (existing.bytes || 0)) {
      await OttDownload.updateOne({ _id: existing._id }, { $set: { bytes: bump } });
      return { download: { ...existing.toObject(), bytes: bump }, created: false };
    }
    return { download: existing.toObject(), created: false };
  }

  const content = await Content.findById(contentId).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });

  const school = await resolveSchoolForStudent(student);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }
  // No quota re-check: request already reserved usage; offline backfill must still count.
  const bytes = await resolveCountedDownloadBytes(content, bytesFromClient);
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  return createOttDownloadEntitlement({
    userId,
    schoolId: school._id,
    contentId,
    bytes,
    mapped,
  });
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

export async function resolveSchoolForTeacher(teacherId) {
  if (!teacherId || !mongoose.Types.ObjectId.isValid(String(teacherId))) return null;
  const teacher = await Teacher.findById(teacherId).select('adminId').lean();
  if (!teacher?.adminId) return null;
  return resolveSchoolForAdminId(teacher.adminId);
}

/** Teachers inherit school OTT mode (download / stream / hybrid) from their school admin. */
export async function getOttRestrictionsForTeacher(teacherId) {
  const teacher = await Teacher.findById(teacherId).select('adminId').lean();
  if (!teacher?.adminId) return mergeOttRestrictions(null);
  return getOttRestrictionsForAdmin(teacher.adminId);
}

/** Teacher portal — personal monthly quota (each user gets their own GB cap). */
export async function getQuotaStatusForTeacher(teacherId) {
  const restrictions = await getOttRestrictionsForTeacher(teacherId);
  const base = await buildPerUserQuotaStatus(restrictions, teacherId);
  return {
    ...base,
    teacherBytesUsed: base.schoolBytesUsed,
  };
}

export async function assertCanDownloadContentForTeacher(teacherId, content) {
  const restrictions = await getOttRestrictionsForTeacher(teacherId);
  assertSchoolOttAccess(restrictions, 'download');
  const delivery = getDeliveryPolicy(restrictions);
  if (!delivery.mobileDownloads) {
    const err = new Error('Downloads are disabled for your school. Contact your super admin.');
    err.status = 403;
    err.code = 'MOBILE_DOWNLOADS_DISABLED';
    throw err;
  }

  const status = await getQuotaStatusForTeacher(teacherId);
  const need = await resolveNeededDownloadBytes(content);

  if (!status.canDownloadMore) {
    const err = new Error(
      'Your monthly download quota is used. Quota resets next calendar month.',
    );
    err.status = 403;
    err.code = 'QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  if (need > 0 && status.schoolBytesRemaining < need) {
    const err = new Error('Not enough monthly download quota remaining for this video.');
    err.status = 403;
    err.code = 'USER_QUOTA_EXCEEDED';
    err.data = status;
    throw err;
  }
  return { restrictions, status, estimatedBytes: need };
}

/** Same visibility rules as loadTeacherOttCatalog — keeps browse list and download access in sync. */
async function teacherOttRowAllowedInCatalog(row, teacherAssignments, restrictions) {
  const { matchesSchoolContentAccess } = await import('../utils/studentOttAccess.js');
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const { normalizeClassNumberLabel } = await import('../utils/studentClassContent.js');
  const { isClassLicensedForTeacher, teacherSlotIncludesSubject } = await import(
    './teacherProductScope.js'
  );
  const { normalizeProductCode } = await import('../constants/products.js');
  const { productCodesMatchCatalog } = await import('../utils/productCatalogMatch.js');

  const classNum = normalizeClassNumberLabel(row.classNumber || row.subject?.classNumber);
  const rowProductCode = normalizeProductCode(row.productCode || row.subject?.productCode);
  const subjectName = String(row.subject?.name || row.subjectName || row.title || '').trim();
  const hasPathFolder =
    row.pathTopicFolderId != null && String(row.pathTopicFolderId).trim() !== '';

  const productRows = rowProductCode
    ? teacherAssignments.filter((a) => productCodesMatchCatalog(rowProductCode, a.productCode))
    : teacherAssignments;
  if (!productRows.length) return false;

  // My Programs folder videos are product-scoped (same as teacherLearningPathContent
  // path-folder rows) — do not require a class/subject slot match on the OTT title.
  if (hasPathFolder) {
    const mapped = mapContentMediaUrls(row);
    return matchesSchoolContentAccess(mapped, restrictions);
  }

  if (classNum) {
    const slot = isClassLicensedForTeacher(classNum, rowProductCode, teacherAssignments);
    if (!slot) return false;
    if (subjectName && !teacherSlotIncludesSubject(slot, subjectName)) return false;
  } else if (subjectName) {
    const anySlotAllows = productRows.some((assignment) =>
      (assignment.classLicenses || []).some((slot) =>
        teacherSlotIncludesSubject(slot, subjectName),
      ),
    );
    if (!anySlotAllows) return false;
  }

  const mapped = mapContentMediaUrls(row);
  return matchesSchoolContentAccess(mapped, restrictions);
}

export async function teacherCanAccessOttContent(teacherId, contentId) {
  const teacher = await Teacher.findById(teacherId).select('adminId productAssignments').lean();
  if (!teacher?.adminId) return false;

  const { getTeacherProductAssignments } = await import('./teacherProductScope.js');
  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (!teacherAssignments.length) return false;

  const content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  })
    .populate('subject', 'name classNumber productCode')
    .lean();
  if (!content) return false;

  const restrictions = await getOttRestrictionsForTeacher(teacherId);
  return teacherOttRowAllowedInCatalog(content, teacherAssignments, restrictions);
}

function resolveContentFileUrl(row) {
  const direct = String(row?.fileUrl || '').trim();
  if (direct) return direct;
  const urls = row?.fileUrls;
  if (Array.isArray(urls)) {
    for (const entry of urls) {
      const u = String(entry || '').trim();
      if (u) return u;
    }
  }
  return '';
}

export async function loadTeacherOttCatalog(teacherId, { videosOnly = false } = {}) {
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const { normalizeClassNumberLabel } = await import('../utils/studentClassContent.js');
  const { getTeacherProductAssignments } = await import('./teacherProductScope.js');
  const { normalizeProductCode } = await import('../constants/products.js');

  const teacher = await Teacher.findById(teacherId).select('adminId productAssignments').lean();
  if (!teacher?.adminId) return [];

  const teacherAssignments = await getTeacherProductAssignments(teacher, { strict: false });
  if (!teacherAssignments.length) return [];

  const productCodes = [
    ...new Set(
      teacherAssignments
        .map((row) => normalizeProductCode(row.productCode))
        .filter(Boolean),
    ),
  ];
  if (!productCodes.length) return [];

  // Stored content codes can be alias variants of the assignment code
  // (e.g. IIT___RISERS vs IIT_RISERS) — exact $in would drop them all.
  const { productCodesMatchCatalog } = await import('../utils/productCatalogMatch.js');
  const storedCodes = await Content.distinct('productCode', {
    contentChannel: 'ott',
    isActive: { $ne: false },
  });
  const matchedCodes = storedCodes.filter(
    (code) => !code || productCodes.some((mine) => productCodesMatchCatalog(mine, code)),
  );
  if (!matchedCodes.length) return [];

  const [restrictions, rows] = await Promise.all([
    getOttRestrictionsForTeacher(teacherId),
    Content.find({
      contentChannel: 'ott',
      isActive: { $ne: false },
      productCode: { $in: matchedCodes },
    })
      .select(
        '_id title type contentType fileUrl fileUrls downloadUrl streamVideoId thumbnailUrl size duration classNumber productCode contentChannel catalogOrder createdAt chapter subject publishSchedule pathTopicFolderId',
      )
      .populate('subject', 'name classNumber productCode')
      .sort({ catalogOrder: 1, createdAt: 1 })
      .lean(),
  ]);

  const items = [];
  const seen = new Set();
  const { isOttContentVisibleNow } = await import('../utils/ottPublishSchedule.js');

  for (const row of rows) {
    const id = String(row._id);
    if (seen.has(id)) continue;
    if (videosOnly && row.type !== 'Video') continue;
    if (!(await teacherOttRowAllowedInCatalog(row, teacherAssignments, restrictions))) continue;
    if (!isOttContentVisibleNow(row)) continue;

    const mapped = mapContentMediaUrls(row);
    const classNum = normalizeClassNumberLabel(row.classNumber || row.subject?.classNumber);
    const rowProductCode = normalizeProductCode(row.productCode || row.subject?.productCode);
    const subjectName = String(row.subject?.name || row.subjectName || '').trim();

    seen.add(id);
    items.push({
      _id: id,
      title: mapped.title || 'Untitled',
      chapter: String(mapped.chapter || '').trim(),
      description: mapped.description || '',
      fileUrl: resolveContentFileUrl(mapped),
      downloadUrl: toClientOttDownloadUrl(mapped) || '',
      streamVideoId: mapped.streamVideoId || '',
      size: Number(mapped.size) || 0,
      classNumber: classNum,
      subjectName: subjectName || mapped.subject?.name || '',
      productCode: rowProductCode || mapped.productCode,
      thumbnailUrl: mapped.thumbnailUrl || '',
      duration: mapped.duration || 0,
      contentChannel: 'ott',
      catalogOrder: typeof mapped.catalogOrder === 'number' ? mapped.catalogOrder : 0,
      createdAt: mapped.createdAt || row.createdAt || null,
    });
  }

  const { compareVideosByChapter } = await import('../utils/catalogOrder.js');
  const sorted = items.sort(compareVideosByChapter);
  const { attachStreamViewStatsToCatalog } = await import('./ottUsageService.js');
  const { getOttDeliverySettings } = await import('./ottStreamService.js');
  const delivery = getOttDeliverySettings(restrictions);
  return attachStreamViewStatsToCatalog(teacherId, sorted, delivery.maxVideoViews);
}

export async function listTeacherDownloads(teacherId) {
  return OttDownload.find({ userId: teacherId }).sort({ createdAt: -1 }).lean();
}

export async function requestTeacherDownload(teacherId, contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw Object.assign(new Error('Invalid content id'), { status: 400 });
  }

  const teacher = await Teacher.findById(teacherId).select('adminId email').lean();
  if (!teacher) {
    throw Object.assign(new Error('Teacher not found'), { status: 404 });
  }

  const existing = await OttDownload.findOne({ userId: teacherId, contentId }).lean();
  if (existing) {
    await assertCanDownloadContentForTeacher(teacherId, { size: existing.bytes });
    return {
      alreadyDownloaded: true,
      download: existing,
      downloadUrl: buildAuthenticatedOttDownloadServePath('teacher', contentId),
      subtitleUrl: existing.subtitleUrl || null,
      subtitleLanguage: existing.subtitleLanguage || 'en',
      bytes: existing.bytes,
      title: existing.title || 'Video',
    };
  }

  const allowed = await teacherCanAccessOttContent(teacherId, contentId);
  if (!allowed) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  let content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  }).lean();

  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }

  const restrictions = await getOttRestrictionsForTeacher(teacherId);
  const { matchesSchoolContentAccess } = await import('../utils/studentOttAccess.js');
  if (!matchesSchoolContentAccess(content, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  content = await ensureOttContentDualAssets(content);

  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  const actualBytes = await resolveOttContentBytes(mapped);
  const hasStream = Boolean(String(mapped.streamVideoId || content.streamVideoId || '').trim());
  if (!actualBytes && !hasStream) {
    throw Object.assign(
      new Error(
        'Video file is missing on the server. Re-upload it in Super Admin → Viswam OTT Studio.',
      ),
      { status: 404, code: 'FILE_NOT_FOUND' },
    );
  }

  await assertCanDownloadContentForTeacher(teacherId, {
    ...content,
    size: actualBytes || content.size || content.fileSizeBytes || 0,
  });

  assertOttDownloadUrlReady(mapped);
  const downloadUrl = buildAuthenticatedOttDownloadServePath('teacher', contentId);

  const school = await resolveSchoolForTeacher(teacherId);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  const entitlementBytes =
    actualBytes || Number(content.size) || Number(content.fileSizeBytes) || 0;
  await createOttDownloadEntitlement({
    userId: teacherId,
    schoolId: school._id,
    contentId,
    bytes: entitlementBytes,
    mapped,
  });

  return {
    alreadyDownloaded: false,
    downloadUrl,
    subtitleUrl: mapped.subtitleUrl || null,
    subtitleLanguage: mapped.subtitleLanguage || 'en',
    bytes: entitlementBytes,
    title: mapped.title || 'Video',
    content: {
      _id: mapped._id,
      title: mapped.title || 'Video',
      fileUrl: downloadUrl,
      thumbnailUrl: mapped.thumbnailUrl,
      duration: mapped.duration,
      size: actualBytes,
      streamVideoId: mapped.streamVideoId || '',
    },
  };
}

export async function confirmTeacherDownload(teacherId, contentId, bytesFromClient) {
  const teacher = await Teacher.findById(teacherId);
  if (!teacher) throw Object.assign(new Error('Teacher not found'), { status: 404 });

  const existing = await OttDownload.findOne({ userId: teacherId, contentId });
  if (existing) {
    const bump = Math.max(0, Math.floor(Number(bytesFromClient) || 0));
    if (bump > (existing.bytes || 0)) {
      await OttDownload.updateOne({ _id: existing._id }, { $set: { bytes: bump } });
      return { download: { ...existing.toObject(), bytes: bump }, created: false };
    }
    return { download: existing.toObject(), created: false };
  }

  const content = await Content.findById(contentId).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });

  const school = await resolveSchoolForTeacher(teacherId);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  // No quota re-check: request already reserved usage; offline backfill must still count.
  const bytes = await resolveCountedDownloadBytes(content, bytesFromClient);
  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const mapped = mapContentMediaUrls(content);
  return createOttDownloadEntitlement({
    userId: teacherId,
    schoolId: school._id,
    contentId,
    bytes,
    mapped,
  });
}
