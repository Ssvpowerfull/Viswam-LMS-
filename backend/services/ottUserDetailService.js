import mongoose from 'mongoose';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import School from '../models/School.js';
import Content from '../models/Content.js';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import { loadTeacherOttCatalog } from './ottDownloadService.js';
import { getOttDeliverySettings } from './ottStreamService.js';
import { mergeOttRestrictions } from './ottRestrictionService.js';
import { resolveStudentClassDoc } from '../utils/studentClassSubjects.js';
import { loadStudentLibraryContents } from '../utils/studentLibraryContents.js';
import { buildStudentOttContext, filterOttContentsForStudent, matchesSchoolContentAccess } from '../utils/studentOttAccess.js';
import { getProductAssignmentsForAdmin, resolveProductCodeForClassNumber, resolveProductCodesForAdmin } from './productLicenseService.js';
import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';

const notFound = () => Object.assign(new Error('Login not found in this school'), { status: 404 });
const idOf = (value) => String(value?._id || value || '');
const number = (value) => Math.max(0, Number(value) || 0);
const percent = (value) => Math.min(100, Math.round(number(value)));
const streamCount = (row) => row?.analyticsLegacy
  ? number(row.analyticsLegacy.totalViews) + Object.values(row.monthlyViews || {}).reduce((sum, month) => sum + number(month.views), 0)
  : number(row?.totalViews);

/** School (admin) login sees every active OTT video of the school's licensed products — same query as admin OTT browse. */
async function loadAdminOttCatalog(adminId, restrictions) {
  const productCodes = [...new Set((await resolveProductCodesForAdmin(adminId)).map(normalizeProductCode).filter(Boolean))];
  if (!productCodes.length) return [];
  const rows = await Content.find({ contentChannel: 'ott', isActive: { $ne: false }, productCode: { $in: productCodes } })
    .populate('subject', 'name classNumber productCode')
    .lean();
  return rows.filter((row) => row.type === 'Video' && matchesSchoolContentAccess(row, restrictions));
}

/** Resolve the same current class, product, subject, schedule and school visibility as OTT browse. */
export async function loadAccessibleOttVideos(user, role, school) {
  const restrictions = mergeOttRestrictions(school);
  const delivery = getOttDeliverySettings(restrictions);
  if (delivery.suspended || (!delivery.streamingEnabled && !delivery.downloadsEnabled)) return [];
  if (role === 'teacher') return loadTeacherOttCatalog(user._id, { videosOnly: true });
  if (role === 'admin') return loadAdminOttCatalog(user._id, restrictions);

  const studentClass = await resolveStudentClassDoc(user);
  const library = await loadStudentLibraryContents(user._id, user, studentClass, user.assignedAdmin?.board, {
    channel: 'ott', limit: 0,
  });
  const context = await buildStudentOttContext(user, studentClass, library.librarySubjectIds, library.contentSubjectIds);
  const assignments = await getProductAssignmentsForAdmin(user.assignedAdmin?._id || user.assignedAdmin);
  const productCode = normalizeProductCode(studentClass?.productCode) ||
    normalizeProductCode(user.assignedClass?.productCode) ||
    resolveProductCodeForClassNumber(library.studentClassNum, assignments);
  return filterOttContentsForStudent(library.contents, context, restrictions).filter((row) => {
    const rowCode = normalizeProductCode(row.productCode || row.subject?.productCode);
    return row.type === 'Video' && (!productCode || !rowCode ||
      productCodesMatchCatalog(productCode, rowCode, row.subject?.name || row.subject?.code));
  });
}

/** Join distinct videos, retaining historical activity outside the current licensed catalog. */
export function buildOttUserVideoDetail({ accessible, downloads, streams, progress, historicalContent = [] }) {
  const catalog = new Map(accessible.map((row) => [idOf(row), row]));
  const titles = new Map([...historicalContent, ...accessible].map((row) => [idOf(row), row.title]));
  const byDownload = new Map(downloads.map((row) => [idOf(row.contentId), row]));
  const byStream = new Map(streams.filter((row) => streamCount(row) > 0).map((row) => [idOf(row.contentId), row]));
  const byProgress = new Map(progress.map((row) => [idOf(row.contentId), row]));
  const ids = new Set([...catalog.keys(), ...byDownload.keys(), ...byStream.keys(), ...byProgress.keys()]);
  const hasModePlayback = (watch, mode) => {
    const row = watch?.[mode];
    if (!row) return false;
    return Boolean(row.lastWatchedAt) || number(row.watchTimeSeconds) > 0 || number(row.progressPercent) > 0;
  };
  const modePercent = (watch, mode) => (hasModePlayback(watch, mode) ? percent(watch[mode].progressPercent) : null);
  const videos = [...ids].map((contentId) => {
    const download = byDownload.get(contentId);
    const stream = byStream.get(contentId);
    const watch = byProgress.get(contentId);
    const watched = number(watch?.watchTimeSeconds) > 0 || Boolean(watch?.completed) ||
      number(watch?.progressPercent) > 0;
    const overall = percent(watch?.progressPercent);
    const streamed = streamCount(stream) > 0 || hasModePlayback(watch, 'stream');
    const downloaded = Boolean(download) || hasModePlayback(watch, 'download');
    let streamProgressPercent = modePercent(watch, 'stream');
    let downloadProgressPercent = modePercent(watch, 'download');
    // Combined-only records (no stream/download subdocument) still have an
    // overall %. Attribute it to the mode that actually happened so streaming-
    // only schools are not shown as "—" in Streaming watched.
    if (streamProgressPercent == null && watched && (streamed || !downloaded)) {
      streamProgressPercent = overall;
    }
    if (downloadProgressPercent == null && watched && downloaded) {
      downloadProgressPercent = overall;
    }
    const streamViews = Math.max(streamCount(stream), streamProgressPercent == null ? 0 : 1);
    return {
      contentId,
      title: titles.get(contentId) || watch?.title || download?.title || 'Unavailable video',
      hasAccess: catalog.has(contentId),
      downloaded: Boolean(download),
      downloadedAt: download?.createdAt || null,
      downloadBytes: number(download?.bytes),
      streamViews,
      lastStreamedAt: stream?.lastViewedAt || watch?.stream?.lastWatchedAt || null,
      watched,
      completed: Boolean(watch?.completed),
      progressPercent: Math.max(overall, streamProgressPercent || 0, downloadProgressPercent || 0),
      streamProgressPercent,
      downloadProgressPercent,
      watchMinutes: Math.round(number(watch?.watchTimeSeconds) / 60),
      lastWatchedAt: watch?.lastWatchedAt || null,
    };
  }).sort((a, b) => Number(b.hasAccess) - Number(a.hasAccess) || a.title.localeCompare(b.title));
  const currentVideos = videos.filter((row) => row.hasAccess);
  const watchedVideos = currentVideos.filter((row) => row.watched).length;
  const completedVideos = currentVideos.filter((row) => row.completed).length;
  const streamedIds = new Set([
    ...byStream.keys(),
    ...videos.filter((row) => row.streamProgressPercent != null).map((row) => row.contentId),
  ]);
  return {
    summary: {
      downloadedVideos: byDownload.size,
      streamedVideos: streamedIds.size,
      totalStreamViews: streams.reduce((sum, row) => sum + streamCount(row), 0),
      accessibleVideos: currentVideos.length,
      watchedVideos,
      completedVideos,
      notStartedVideos: currentVideos.length - watchedVideos,
      progressPercent: currentVideos.length ? Math.round(watchedVideos / currentVideos.length * 100) : 0,
      completionPercent: currentVideos.length ? Math.round(completedVideos / currentVideos.length * 100) : 0,
    },
    videos,
  };
}

export async function getSchoolOttUserDetail(schoolId, userId) {
  if (![schoolId, userId].every((id) => mongoose.Types.ObjectId.isValid(String(id || '')))) {
    throw Object.assign(new Error('Invalid school or login id'), { status: 400 });
  }
  const school = await School.findById(schoolId).lean();
  if (!school) throw notFound();
  const admin = await User.findOne({ schoolId, role: 'admin' }).select('_id').lean();
  const adminId = admin?._id || school.adminUserId;
  const [student, teacher, schoolLogin] = await Promise.all([
    User.findOne({ _id: userId, schoolId, role: 'student' })
      .select('fullName username email lastLogin schoolId assignedAdmin assignedClass assignedSubjects classNumber board curriculumBoard licensedProductCode')
      .populate('assignedAdmin', 'board curriculumBoard productCodes primaryProductCode schoolId')
      .populate('assignedClass', 'classNumber section assignedSubjects productCode')
      .lean(),
    adminId ? Teacher.findOne({ _id: userId, adminId })
      .select('fullName username email lastLogin adminId productAssignments subjects')
      .populate('subjects', 'name').lean() : null,
    User.findOne({ _id: userId, schoolId, role: 'admin' }).select('fullName username email lastLogin').lean(),
  ]);
  const user = student || teacher || schoolLogin;
  if (!user) throw notFound();
  const role = student ? 'student' : teacher ? 'teacher' : 'admin';
  const [accessible, downloads, streams, progress] = await Promise.all([
    loadAccessibleOttVideos(user, role, school),
    OttDownload.find({ userId, schoolId }).select('contentId title bytes createdAt').lean(),
    OttVideoView.find({ userId, schoolId }).select('contentId totalViews lastViewedAt analyticsLegacy monthlyViews').lean(),
    OttWatchProgress.find({ userId }).select('contentId title progressPercent completed watchTimeSeconds lastWatchedAt stream download').lean(),
  ]);
  const currentIds = new Set(accessible.map(idOf));
  const historicalIds = [...new Set([...downloads, ...streams, ...progress].map((row) => idOf(row.contentId)))]
    .filter((id) => !currentIds.has(id) && mongoose.Types.ObjectId.isValid(id));
  const historicalContent = historicalIds.length
    ? await Content.find({ _id: { $in: historicalIds } }).select('_id title').lean() : [];
  return {
    schoolId: String(schoolId),
    user: {
      userId: String(userId), role,
      name: (role === 'admin' && school.name) || user.fullName || user.username || user.email || 'User',
      username: user.username || '', email: user.email || '', lastLoginAt: user.lastLogin || null,
    },
    scope: 'all-time',
    ...buildOttUserVideoDetail({ accessible, downloads, streams, progress, historicalContent }),
  };
}
