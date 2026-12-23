import mongoose from 'mongoose';
import Content from '../models/Content.js';
import OttVideoView from '../models/OttVideoView.js';
import { preserveLegacyStreamHistory, streamStartedUpdate } from './ottMonthlyStreamService.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import {
  assertSchoolOttAccess,
  getOttRestrictionsForAdmin,
  mergeOttRestrictions,
  resolveSchoolForAdminId,
} from './ottRestrictionService.js';
import {
  ottModeAllowsStream,
  normalizeMaxVideoViews,
} from '../constants/ottDelivery.js';
import {
  contentHasStream,
  generateStreamPlaybackUrl,
  pickOttCastPlaybackUrl,
  resolveContentDownloadUrl,
} from './bunnyOttService.js';
import { mapContentMediaUrls } from '../utils/mediaUrl.js';
import {
  getOttRestrictionsForStudent,
  studentCanAccessOttContent,
  buildStudentOttContext,
  resolveSchoolForStudent,
} from '../utils/studentOttAccess.js';

export function getOttDeliverySettings(restrictions) {
  const r = restrictions || mergeOttRestrictions(null);
  const mode = r.mode || 'download';
  return {
    mode,
    monthlyQuotaGB:
      Number(r.limits?.schoolMonthlyDownloadGB ?? r.monthlyQuotaGB) || 10,
    streamingEnabled: r.streamingEnabled !== false && ottModeAllowsStream(mode),
    downloadsEnabled: r.downloadsEnabled !== false && (mode === 'download' || mode === 'hybrid'),
    maxVideoViews: normalizeMaxVideoViews(r.maxVideoViews),
    suspended: r.status === 'suspended' || r.suspended === true,
  };
}

export async function getViewRecord(userId, schoolId, contentId, maxViews) {
  const policyMax = maxViews ?? null;
  let row = await OttVideoView.findOne({ userId, contentId }).lean();
  if (!row) {
    row = (
      await OttVideoView.create({
        userId,
        schoolId,
        contentId,
        totalViews: 0,
        maxViews: policyMax,
      })
    ).toObject();
    return row;
  }

  const storedMax = row.maxViews ?? null;
  if (storedMax === null && policyMax !== null) {
    // Cap introduced on a row that accrued views while unlimited — start fresh.
    await OttVideoView.updateOne(
      { _id: row._id },
      [preserveLegacyStreamHistory(), { $set: { maxViews: policyMax, totalViews: 0, schoolId: new mongoose.Types.ObjectId(String(schoolId)) } }],
    );
    row.maxViews = policyMax;
    row.totalViews = 0;
  } else if (storedMax !== policyMax) {
    // School policy changed (e.g. 2 → 5, 5 → 2, or capped ↔ unlimited).
    await OttVideoView.updateOne({ _id: row._id }, { $set: { maxViews: policyMax, schoolId } });
    row.maxViews = policyMax;
  }

  return row;
}

/** After super-admin changes stream view cap, align stored per-video limits for the school. */
export async function syncSchoolStreamViewLimits(schoolId, maxViews) {
  if (!schoolId) return { modifiedCount: 0 };
  const policyMax = maxViews ?? null;
  const result = await OttVideoView.updateMany(
    { schoolId, maxViews: { $ne: policyMax } },
    { $set: { maxViews: policyMax } },
  );
  return { modifiedCount: result.modifiedCount || 0 };
}

export function assertViewLimitNotReached(viewRow) {
  const max = viewRow?.maxViews;
  const used = Number(viewRow?.totalViews) || 0;
  if (max != null && used >= max) {
    const err = new Error(
      'View limit reached for this video. Please contact your administrator if additional access is required.',
    );
    err.status = 403;
    err.code = 'VIEW_LIMIT_REACHED';
    err.data = { totalViews: used, maxViews: max };
    throw err;
  }
}

async function resolveSchoolIdForUser(user, role) {
  if (user.schoolId) return user.schoolId;
  if (role === 'student') {
    const school = await resolveSchoolForStudent(user);
    return school?._id || null;
  }
  if (role === 'admin') {
    const school = await resolveSchoolForAdminId(user._id);
    return school?._id || null;
  }
  if (role === 'teacher') {
    const teacher = await Teacher.findById(user._id).select('adminId').lean();
    if (teacher?.adminId) {
      const school = await resolveSchoolForAdminId(teacher.adminId);
      return school?._id || null;
    }
  }
  return null;
}

async function loadOttContent(contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw Object.assign(new Error('Invalid content id'), { status: 400 });
  }
  const content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  })
    .populate('subject', 'name classNumber productCode')
    .lean();
  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }
  return content;
}

/** Load OTT content with both download + stream assets (auto-provision on first play). */
async function loadStreamReadyOttContent(contentId) {
  let content = await loadOttContent(contentId);
  const { ensureOttContentFullyProvisioned } = await import('./ottVideoProvisionService.js');
  const result = await ensureOttContentFullyProvisioned(content);
  return result.content;
}

function withStreamDeliveryUrls(content, playback) {
  const mapped = mapContentMediaUrls(content);
  const downloadUrl = resolveContentDownloadUrl(mapped, mapped.fileUrl || '');
  return {
    ...playback,
    downloadUrl: downloadUrl || mapped.fileUrl || undefined,
    fileUrl: mapped.fileUrl || undefined,
  };
}

function buildDirectPlaybackPayload(content) {
  const mapped = mapContentMediaUrls(content);
  const downloadUrl = resolveContentDownloadUrl(mapped, mapped.fileUrl || '');
  const rawUrls = [
    ...(Array.isArray(mapped.fileUrls) ? mapped.fileUrls : []),
    mapped.downloadUrl,
    downloadUrl,
    mapped.fileUrl,
  ]
    .map((u) => String(u || '').trim())
    .filter(Boolean);
  const nativeUrls = [...new Set(rawUrls)];
  const playbackUrl = nativeUrls[0] || '';
  if (!playbackUrl) return null;
  const hlsUrl = nativeUrls.find((u) => u.toLowerCase().includes('.m3u8')) || null;
  const mp4Url = nativeUrls.find((u) => u.toLowerCase().includes('.mp4')) || null;
  const payload = {
    playbackUrl,
    hlsUrl,
    mp4Url,
    mp4Urls: mp4Url ? [mp4Url] : [],
    nativePlaybackUrl: playbackUrl,
    downloadUrl: downloadUrl || mapped.fileUrl || undefined,
    fileUrl: mapped.fileUrl || undefined,
  };
  const castUrl = pickOttCastPlaybackUrl(payload);
  return castUrl ? { ...payload, castUrl } : payload;
}

/** Subtitle sidecar (public URL + language) attached to every playback payload
 * so student / teacher / admin players all get captions the same way. */
function subtitleFieldsForContent(content) {
  const mapped = mapContentMediaUrls(content);
  const subtitleUrl = String(mapped?.subtitleUrl || '').trim();
  if (!subtitleUrl) return { subtitleUrl: null, subtitleLanguage: null };
  return {
    subtitleUrl,
    subtitleLanguage: String(content?.subtitleLanguage || 'en').trim() || 'en',
  };
}

async function buildPlaybackForContent(content) {
  const subtitles = subtitleFieldsForContent(content);
  if (contentHasStream(content)) {
    return {
      ...withStreamDeliveryUrls(content, await generateStreamPlaybackUrl(content.streamVideoId)),
      ...subtitles,
    };
  }
  const fallback = buildDirectPlaybackPayload(content);
  if (fallback) return { ...fallback, ...subtitles };
  throw Object.assign(
    new Error(
      'Streaming source is unavailable for this video. Sync it in Super Admin → OTT Studio and try again.',
    ),
    { status: 404, code: 'STREAM_NOT_CONFIGURED' },
  );
}

async function assertStudentStreamAccess(student, content) {
  const restrictions = await getOttRestrictionsForStudent(student);
  const delivery = getOttDeliverySettings(restrictions);
  if (!delivery.streamingEnabled) {
    throw Object.assign(new Error('Streaming is not enabled for your school.'), {
      status: 403,
      code: 'STREAMING_DISABLED',
    });
  }
  assertSchoolOttAccess(restrictions, 'stream');

  const { resolveStudentClassDoc } = await import('../utils/studentClassSubjects.js');
  const { resolveStudentSubjectIdsForLibrary } = await import('../utils/studentLibraryContents.js');
  const { resolveSubjectContentIdsMany } = await import('../utils/resolveSubjectContentIds.js');
  const { resolveStudentContentBoard } = await import('../utils/studentLibraryContents.js');

  const studentClassDoc = await resolveStudentClassDoc(student);
  const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(student, studentClassDoc);
  const boardUpper = resolveStudentContentBoard(student, student?.assignedAdmin?.board);
  const contentSubjectIds = librarySubjectIds.length
    ? await resolveSubjectContentIdsMany(librarySubjectIds, { board: boardUpper })
    : [];
  const ottCtx = await buildStudentOttContext(
    student,
    studentClassDoc,
    librarySubjectIds,
    contentSubjectIds,
  );
  if (!studentCanAccessOttContent(content, ottCtx, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }
  return { restrictions, delivery };
}

/** S-02: a refreshed link may extend a view already in progress, never start a new one. */
export const STREAM_REFRESH_WINDOW_MS = 8 * 60 * 60 * 1000;

export function streamSessionNeedsRevalidation(viewRow, now = Date.now()) {
  const started = viewRow?.lastViewedAt ? new Date(viewRow.lastViewedAt).getTime() : NaN;
  return Number.isFinite(started) && now - started > STREAM_REFRESH_WINDOW_MS;
}

export function assertStreamRefreshAllowed(viewRow, now = Date.now()) {
  const started = viewRow?.lastViewedAt ? new Date(viewRow.lastViewedAt).getTime() : NaN;
  if (!Number.isFinite(started)) {
    const err = new Error('This viewing session has ended. Start the video again to continue.');
    err.status = 403;
    err.code = 'STREAM_REFRESH_NOT_ALLOWED';
    throw err;
  }
  // After eight hours the existing stream access checks revalidate the session.
  // Refresh still never starts a new view or increments the view count.
  return { revalidate: streamSessionNeedsRevalidation(viewRow, now) };
}

/** Request = view-limit check for a new view; refresh = re-sign the link for a view already started. */
function assertStreamAllowed(viewRow, refresh) {
  if (refresh) assertStreamRefreshAllowed(viewRow);
  else assertViewLimitNotReached(viewRow);
}

export async function requestStudentStream(userId, contentId, { refresh = false } = {}) {
  const student = await User.findById(userId).populate('assignedAdmin', 'schoolId board').lean();
  if (!student || student.role !== 'student') {
    throw Object.assign(new Error('Student only'), { status: 403 });
  }

  let content = await loadOttContent(contentId);
  const { delivery } = await assertStudentStreamAccess(student, content);
  content = await loadStreamReadyOttContent(contentId);
  const school = await resolveSchoolForStudent(student);
  if (!school?._id) {
    throw Object.assign(new Error('School not linked to your account'), { status: 403 });
  }

  const viewRow = await getViewRecord(userId, school._id, contentId, delivery.maxVideoViews);
  assertStreamAllowed(viewRow, refresh);

  const playback = await buildPlaybackForContent(content);

  return {
    contentId: String(content._id),
    title: content.title || 'Video',
    ...playback,
    viewsUsed: viewRow.totalViews,
    maxViews: viewRow.maxViews,
    viewsRemaining:
      viewRow.maxViews != null
        ? Math.max(0, viewRow.maxViews - viewRow.totalViews)
        : null,
  };
}

export async function confirmStreamStarted(userId, contentId, { role = 'student' } = {}) {
  const content = await loadOttContent(contentId);
  let schoolId = null;
  let maxViews = null;

  if (role === 'student') {
    const student = await User.findById(userId).lean();
    const restrictions = await getOttRestrictionsForStudent(student);
    const delivery = getOttDeliverySettings(restrictions);
    maxViews = delivery.maxVideoViews;
    const school = await resolveSchoolForStudent(student);
    schoolId = school?._id;
  } else if (role === 'admin') {
    const restrictions = await getOttRestrictionsForAdmin(userId);
    const delivery = getOttDeliverySettings(restrictions);
    maxViews = delivery.maxVideoViews;
    const school = await resolveSchoolForAdminId(userId);
    schoolId = school?._id;
  } else if (role === 'teacher') {
    const teacher = await Teacher.findById(userId).select('adminId').lean();
    const restrictions = await getOttRestrictionsForAdmin(teacher?.adminId);
    const delivery = getOttDeliverySettings(restrictions);
    maxViews = delivery.maxVideoViews;
    const school = await resolveSchoolForAdminId(teacher?.adminId);
    schoolId = school?._id;
  }

  if (!schoolId) {
    throw Object.assign(new Error('School not found'), { status: 403 });
  }

  const viewRow = await getViewRecord(userId, schoolId, contentId, maxViews);
  assertViewLimitNotReached(viewRow);

  const updated = await OttVideoView.findOneAndUpdate(
    { userId, contentId },
    streamStartedUpdate(new mongoose.Types.ObjectId(String(schoolId))),
    { new: true, upsert: true },
  ).lean();

  await Content.updateOne({ _id: contentId }, { $inc: { views: 1 } });

  return {
    contentId: String(contentId),
    totalViews: updated.totalViews,
    maxViews: updated.maxViews,
    viewsRemaining:
      updated.maxViews != null
        ? Math.max(0, updated.maxViews - updated.totalViews)
        : null,
  };
}

export async function requestAdminStream(adminId, contentId, { refresh = false } = {}) {
  const restrictions = await getOttRestrictionsForAdmin(adminId);
  const delivery = getOttDeliverySettings(restrictions);
  if (!delivery.streamingEnabled) {
    throw Object.assign(new Error('Streaming is not enabled for your school.'), {
      status: 403,
      code: 'STREAMING_DISABLED',
    });
  }
  assertSchoolOttAccess(restrictions, 'stream');

  const content = await loadStreamReadyOttContent(contentId);

  const school = await resolveSchoolForAdminId(adminId);
  const viewRow = await getViewRecord(adminId, school._id, contentId, delivery.maxVideoViews);
  assertStreamAllowed(viewRow, refresh);

  const playback = await buildPlaybackForContent(content);
  return {
    contentId: String(content._id),
    title: content.title || 'Video',
    ...playback,
    viewsUsed: viewRow.totalViews,
    maxViews: viewRow.maxViews,
    viewsRemaining:
      viewRow.maxViews != null
        ? Math.max(0, viewRow.maxViews - viewRow.totalViews)
        : null,
  };
}

export async function requestTeacherStream(teacherId, contentId, { refresh = false } = {}) {
  const teacher = await Teacher.findById(teacherId).select('adminId').lean();
  if (!teacher?.adminId) {
    throw Object.assign(new Error('Teacher school not linked'), { status: 403 });
  }
  const restrictions = await getOttRestrictionsForAdmin(teacher.adminId);
  const delivery = getOttDeliverySettings(restrictions);
  if (!delivery.streamingEnabled) {
    throw Object.assign(new Error('Streaming is not enabled for your school.'), {
      status: 403,
      code: 'STREAMING_DISABLED',
    });
  }
  assertSchoolOttAccess(restrictions, 'stream');

  const { teacherCanAccessOttContent } = await import('./ottDownloadService.js');
  if (!(await teacherCanAccessOttContent(teacherId, contentId))) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  const content = await loadStreamReadyOttContent(contentId);

  const school = await resolveSchoolForAdminId(teacher.adminId);
  const viewRow = await getViewRecord(teacherId, school._id, contentId, delivery.maxVideoViews);
  assertStreamAllowed(viewRow, refresh);

  const playback = await buildPlaybackForContent(content);
  return {
    contentId: String(content._id),
    title: content.title || 'Video',
    ...playback,
    viewsUsed: viewRow.totalViews,
    maxViews: viewRow.maxViews,
    viewsRemaining:
      viewRow.maxViews != null
        ? Math.max(0, viewRow.maxViews - viewRow.totalViews)
        : null,
  };
}
