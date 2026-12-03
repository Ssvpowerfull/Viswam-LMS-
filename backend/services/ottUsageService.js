import mongoose from 'mongoose';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttDailyActivity from '../models/OttDailyActivity.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Product from '../models/Product.js';
import School from '../models/School.js';
import { currentMonthKey } from './ottDownloadService.js';
import { resolveCatalogDisplayName } from '../utils/productCatalogMatch.js';
import { adminIdsForSchool, studentRosterFilter } from '../utils/accountSchool.js';

/** Same threshold as school-level engagement reports (OttDailyActivity). */
const ACTIVE_DAY_SECONDS = 10 * 60;

async function titleMapForContentIds(contentIds) {
  const ids = [...new Set(contentIds.map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))];
  if (!ids.length) return new Map();
  const rows = await Content.find({ _id: { $in: ids } }).select('title').lean();
  return new Map(rows.map((c) => [String(c._id), c.title || 'Video']));
}

async function resolveQuotaForRole(userId, role) {
  if (role === 'teacher') {
    const { getQuotaStatusForTeacher } = await import('./ottDownloadService.js');
    return getQuotaStatusForTeacher(userId);
  }
  if (role === 'admin') {
    const { getQuotaStatusForAdmin } = await import('./ottDownloadService.js');
    return getQuotaStatusForAdmin(userId);
  }
  const student = await User.findById(userId).lean();
  const { getQuotaStatusForStudent } = await import('./ottDownloadService.js');
  return getQuotaStatusForStudent(student);
}

function mapDownloadRow(row, titles) {
  const contentId = String(row.contentId);
  return {
    contentId,
    title: row.title || titles.get(contentId) || 'Video',
    bytes: Number(row.bytes) || 0,
    monthKey: row.monthKey || '',
    downloadedAt: row.createdAt || null,
  };
}

function mapStreamRow(row, titles, policyMaxViews) {
  const contentId = String(row.contentId);
  const viewsUsed = Number(row.totalViews) || 0;
  const maxViews = policyMaxViews !== undefined ? policyMaxViews : (row.maxViews ?? null);
  return {
    contentId,
    title: titles.get(contentId) || 'Video',
    viewsUsed,
    maxViews,
    viewsRemaining: maxViews != null ? Math.max(0, maxViews - viewsUsed) : null,
    limitReached: maxViews != null && viewsUsed >= maxViews,
    lastViewedAt: row.lastViewedAt || null,
  };
}

export function buildStreamViewStats(viewsUsed, policyMaxViews) {
  const used = Number(viewsUsed) || 0;
  const maxViews = policyMaxViews ?? null;
  return {
    viewsUsed: used,
    maxViews,
    viewsRemaining: maxViews != null ? Math.max(0, maxViews - used) : null,
    limitReached: maxViews != null && used >= maxViews,
  };
}

/** Attach per-video stream view counts to OTT catalog rows. */
export async function attachStreamViewStatsToCatalog(userId, items = [], policyMaxViews) {
  if (!userId || !Array.isArray(items) || !items.length) return items;
  const contentIds = items
    .map((item) => item._id)
    .filter((id) => mongoose.Types.ObjectId.isValid(String(id)));
  if (!contentIds.length) return items;

  const viewRows = await OttVideoView.find({
    userId,
    contentId: { $in: contentIds },
  })
    .select('contentId totalViews maxViews')
    .lean();

  const byContent = new Map(viewRows.map((row) => [String(row.contentId), row]));

  return items.map((item) => {
    const row = byContent.get(String(item._id));
    const stats = buildStreamViewStats(row?.totalViews, policyMaxViews);
    return {
      ...item,
      ...stats,
    };
  });
}

/** Per-user OTT usage: monthly + all-time downloads and per-video stream counts. */
export async function getUserOttUsageReport(userId, role = 'student') {
  if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
    throw Object.assign(new Error('Invalid user id'), { status: 400 });
  }

  const [quota, downloadRows, streamRows] = await Promise.all([
    resolveQuotaForRole(userId, role),
    OttDownload.find({ userId }).sort({ createdAt: -1 }).lean(),
    OttVideoView.find({ userId }).sort({ lastViewedAt: -1, updatedAt: -1 }).lean(),
  ]);

  const monthKey = quota?.monthKey || currentMonthKey();
  const contentIds = [
    ...downloadRows.map((r) => r.contentId),
    ...streamRows.map((r) => r.contentId),
  ];
  const titles = await titleMapForContentIds(contentIds);

  const monthBytes = downloadRows
    .filter((r) => r.monthKey === monthKey)
    .reduce((sum, r) => sum + (Number(r.bytes) || 0), 0);
  const allTimeBytes = downloadRows.reduce((sum, r) => sum + (Number(r.bytes) || 0), 0);

  const policyMaxViews = quota?.maxVideoViews ?? null;

  return {
    role,
    userId: String(userId),
    quota,
    downloads: {
      monthKey,
      monthBytes,
      allTimeBytes,
      count: downloadRows.length,
      monthCount: downloadRows.filter((r) => r.monthKey === monthKey).length,
      items: downloadRows.map((r) => mapDownloadRow(r, titles)),
    },
    streams: {
      maxViewsPerVideo: policyMaxViews,
      totalViews: streamRows.reduce((sum, r) => sum + (Number(r.totalViews) || 0), 0),
      count: streamRows.length,
      items: streamRows.map((r) => mapStreamRow(r, titles, policyMaxViews)),
    },
  };
}

function displayName(row) {
  return row?.fullName || row?.username || row?.email || 'User';
}

function formatClassAndSection(cls) {
  if (!cls) return '';
  const num = String(cls.classNumber ?? '').trim();
  const sec = String(cls.section ?? '').trim();
  if (cls.name) return String(cls.name).trim();
  if (num && sec) return `${num}-${sec}`;
  return num || sec || '';
}

function productCodesFromAccess(row) {
  return [
    ...(Array.isArray(row?.productCodes) ? row.productCodes : []),
    ...(Array.isArray(row?.productAssignments)
      ? row.productAssignments.map((assignment) => assignment?.productCode)
      : []),
    row?.licensedProductCode,
    row?.primaryProductCode,
  ]
    .map((code) => String(code || '').trim().toUpperCase())
    .filter(Boolean);
}

function productLabelsForAccess(row, nameByCode, fallbackCodes = []) {
  const ownCodes = productCodesFromAccess(row);
  const codes = ownCodes.length ? ownCodes : fallbackCodes;
  return [...new Set(codes)].map((code) =>
    resolveCatalogDisplayName(code, nameByCode.get(code) || code),
  );
}

/** All-time video-start/completion counts stay all-time (not flagged as
 * broken); watch minutes and "last watched" are scoped to the report month
 * separately, since they come from different sources below. */
function watchFieldsFromAgg(
  watch,
  lastWatched,
  monthWatch,
  daysActiveOver10Min = 0,
  legacyMonthWatch = null,
  legacyDaysActiveOver10Min = 0,
  monthStreams = null,
  lastStreamed = null,
) {
  const startedIds = new Set([
    ...(Array.isArray(watch?.startedContentIds) ? watch.startedContentIds : []),
    ...(Array.isArray(monthStreams?.startedContentIds) ? monthStreams.startedContentIds : []),
  ].map(String));
  const videosStarted = startedIds.size || Number(watch?.videosStarted) || 0;
  const videosCompleted = Number(watch?.videosCompleted) || 0;
  const recordedMonthSeconds = Number(monthWatch?.watchSeconds) || 0;
  const progressMonthSeconds = Number(legacyMonthWatch?.watchSeconds) || 0;
  // Daily ledger and per-video monthly snapshots both include stream + download
  // time. Prefer whichever is higher so a download-only daily row cannot hide
  // streamed minutes that were saved on OttWatchProgress.
  const monthWatchSeconds = Math.max(recordedMonthSeconds, progressMonthSeconds);
  const platformSource = recordedMonthSeconds >= progressMonthSeconds ? monthWatch : legacyMonthWatch;
  const platformMinutes = (key) => Math.round((Number(platformSource?.[key]) || 0) / 60);
  const activeDays =
    Number(daysActiveOver10Min) > 0
      ? Number(daysActiveOver10Min)
      : Number(legacyDaysActiveOver10Min) || 0;
  const progressAt = lastWatched?.lastWatchedAt ? new Date(lastWatched.lastWatchedAt).getTime() : 0;
  const streamAt = lastStreamed?.lastWatchedAt ? new Date(lastStreamed.lastWatchedAt).getTime() : 0;
  const latest = streamAt > progressAt ? lastStreamed : lastWatched;
  return {
    lastLoginAt: null,
    totalWatchMinutes: Math.round(monthWatchSeconds / 60),
    apkWatchMinutes: platformMinutes('mobileSeconds'),
    exeWatchMinutes: platformMinutes('desktopSeconds'),
    webWatchMinutes: platformMinutes('webSeconds'),
    videosStarted,
    videosCompleted,
    completionRate: videosStarted > 0 ? Math.round((videosCompleted / videosStarted) * 100) : 0,
    lastWatchedTitle: latest?.lastWatchedTitle || '',
    lastWatchedAt: latest?.lastWatchedAt || null,
    daysActiveOver10Min: activeDays,
  };
}

/** UTC month bounds — `end` is exclusive (first instant of the next month). */
function monthKeyDateRange(monthKey) {
  const key = /^\d{4}-\d{2}$/.test(String(monthKey || '')) ? String(monthKey) : currentMonthKey();
  const start = new Date(`${key}-01T00:00:00.000Z`);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { start, end };
}

async function loadSchoolUsersOttUsageRows(schoolId, adminId, monthKey) {
  const sid = new mongoose.Types.ObjectId(String(schoolId));
  const { start: monthStart, end: monthEnd } = monthKeyDateRange(monthKey);
  const { adminIds } = await adminIdsForSchool(sid);
  const resolvedAdminId = adminId || adminIds[0] || null;
  const studentQuery = studentRosterFilter(sid, adminIds.length ? adminIds : (resolvedAdminId ? [resolvedAdminId] : []));

  const [students, teachers, downloadAgg, streamAgg, monthDownloadAgg, adminAccess, school, products] = await Promise.all([
    User.find(studentQuery)
      .select('fullName username email lastLogin assignedClass productCodes productAssignments licensedProductCode primaryProductCode')
      .populate('assignedClass', 'classNumber section name')
      .lean(),
    resolvedAdminId
      ? Teacher.find({ adminId: resolvedAdminId, isActive: { $ne: false } })
          .select('fullName username email lastLogin subjects productAssignments')
          .populate('subjects', 'name')
          .lean()
      : Promise.resolve([]),
    OttDownload.aggregate([
      { $match: { schoolId: sid } },
      {
        $group: {
          _id: '$userId',
          allTimeBytes: { $sum: '$bytes' },
          downloadCount: { $sum: 1 },
        },
      },
    ]),
    // Month-scoped stream views — never attribute lifetime totals to June/July/etc.
    OttVideoView.aggregate([
      { $match: { schoolId: sid } },
      {
        $project: {
          userId: 1,
          contentId: 1,
          monthViews: { $ifNull: [`$monthlyViews.${monthKey}.views`, 0] },
          monthLast: `$monthlyViews.${monthKey}.lastViewedAt`,
          legacyViews: { $ifNull: ['$totalViews', 0] },
          createdAt: 1,
          lastViewedAt: 1,
        },
      },
      {
        $set: {
          firstMonth: {
            $dateToString: { date: '$createdAt', format: '%Y-%m', timezone: 'UTC', onNull: '' },
          },
          lastMonth: {
            $dateToString: { date: '$lastViewedAt', format: '%Y-%m', timezone: 'UTC', onNull: '' },
          },
        },
      },
      {
        $set: {
          exactLegacy: {
            $and: [
              { $gt: ['$legacyViews', 0] },
              { $eq: ['$firstMonth', monthKey] },
              { $eq: ['$lastMonth', monthKey] },
            ],
          },
        },
      },
      {
        $set: {
          views: {
            $add: ['$monthViews', { $cond: ['$exactLegacy', '$legacyViews', 0] }],
          },
        },
      },
      { $match: { views: { $gt: 0 } } },
      {
        $group: {
          _id: '$userId',
          totalViews: { $sum: '$views' },
          videosStreamed: { $sum: 1 },
        },
      },
    ]),
    OttDownload.aggregate([
      {
        $match: {
          schoolId: sid,
          monthKey,
        },
      },
      {
        $group: {
          _id: '$userId',
          monthBytes: { $sum: '$bytes' },
          monthCount: { $sum: 1 },
        },
      },
    ]),
    resolvedAdminId
      ? User.findById(resolvedAdminId)
          .select('fullName username email lastLogin productCodes productAssignments primaryProductCode')
          .lean()
      : Promise.resolve(null),
    School.findById(sid).select('name').lean(),
    Product.find({ isActive: { $ne: false } }).select('code name').lean(),
  ]);

  const nameByCode = new Map(
    products.map((product) => [String(product.code || '').toUpperCase(), product.name || product.code]),
  );
  const schoolProductCodes = [...new Set(productCodesFromAccess(adminAccess))];

  // The school's own admin login downloads and streams too, so it gets a
  // row of its own (role 'admin') instead of vanishing from the report.
  const schoolLogin = adminAccess?._id ? adminAccess : null;
  const allUserObjectIds = [
    ...(schoolLogin ? [schoolLogin._id] : []),
    ...students.map((s) => s._id),
    ...teachers.map((t) => t._id),
  ];

  let watchAgg = [];
  let lastWatchedAgg = [];
  let monthWatchAgg = [];
  let daysActiveAgg = [];
  let legacyMonthWatchAgg = [];
  let legacyDaysActiveAgg = [];
  let monthStreamStartAgg = [];
  let lastStreamedAgg = [];
  if (allUserObjectIds.length) {
    [
      watchAgg,
      lastWatchedAgg,
      monthWatchAgg,
      daysActiveAgg,
      legacyMonthWatchAgg,
      legacyDaysActiveAgg,
      monthStreamStartAgg,
      lastStreamedAgg,
    ] = await Promise.all([
      // Videos started/completed in the selected report month.
      OttWatchProgress.aggregate([
        {
          $match: {
            userId: { $in: allUserObjectIds },
            lastWatchedAt: { $gte: monthStart, $lt: monthEnd },
          },
        },
        {
          $group: {
            _id: '$userId',
            videosStarted: { $sum: 1 },
            startedContentIds: { $addToSet: '$contentId' },
            videosCompleted: {
              $sum: { $cond: [{ $eq: ['$completed', true] }, 1, 0] },
            },
          },
        },
      ]),
      // "Last watched" — only videos actually touched during the report
      // month, so an old month's report doesn't show today's activity.
      OttWatchProgress.aggregate([
        { $match: { userId: { $in: allUserObjectIds }, lastWatchedAt: { $gte: monthStart, $lt: monthEnd } } },
        { $sort: { lastWatchedAt: -1 } },
        {
          $group: {
            _id: '$userId',
            lastWatchedAt: { $max: '$lastWatchedAt' },
            lastWatchedTitle: { $first: '$title' },
            lastWatchedContentId: { $first: '$contentId' },
          },
        },
      ]),
      // Watch minutes for the report month — OttDailyActivity is a
      // day-partitioned ledger, unlike OttWatchProgress.watchTimeSeconds
      // (an all-time per-video counter that can't be split by month).
      OttDailyActivity.aggregate([
        {
          $match: {
            schoolId: sid,
            userId: { $in: allUserObjectIds },
            dayKey: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` },
          },
        },
        {
          $group: {
            _id: '$userId',
            watchSeconds: { $sum: '$watchSeconds' },
          mobileSeconds: { $sum: '$platformSeconds.mobile' },
          desktopSeconds: { $sum: '$platformSeconds.desktop' },
          webSeconds: { $sum: '$platformSeconds.web' },
          },
        },
      ]),
      OttDailyActivity.aggregate([
        {
          $match: {
            schoolId: sid,
            userId: { $in: allUserObjectIds },
            watchSeconds: { $gte: ACTIVE_DAY_SECONDS },
            dayKey: { $gte: `${monthKey}-01`, $lte: `${monthKey}-31` },
          },
        },
        {
          $group: {
            _id: '$userId',
            daysActiveOver10Min: { $sum: 1 },
          },
        },
      ]),
      // Month-scoped watch time from per-video snapshots (stream + download).
      // Used with OttDailyActivity via Math.max so streamed minutes are not
      // dropped when the daily ledger already has download-only time.
      OttWatchProgress.aggregate([
        {
          $match: {
            userId: { $in: allUserObjectIds },
            [`monthlyProgress.${monthKey}.watchTimeSeconds`]: { $gt: 0 },
          },
        },
        {
          $group: {
            _id: '$userId',
            watchSeconds: { $sum: `$monthlyProgress.${monthKey}.watchTimeSeconds` },
            mobileSeconds: { $sum: `$monthlyProgress.${monthKey}.platformSeconds.mobile` },
            desktopSeconds: { $sum: `$monthlyProgress.${monthKey}.platformSeconds.desktop` },
            webSeconds: { $sum: `$monthlyProgress.${monthKey}.platformSeconds.web` },
          },
        },
      ]),
      OttWatchProgress.aggregate([
        {
          $match: {
            userId: { $in: allUserObjectIds },
            lastWatchedAt: { $gte: monthStart, $lt: monthEnd },
          },
        },
        {
          $group: {
            _id: {
              userId: '$userId',
              dayKey: { $dateToString: { format: '%Y-%m-%d', date: '$lastWatchedAt' } },
            },
            // Use month snapshot seconds only — never all-time watchTimeSeconds
            // (that leaked current totals into past-month "days active").
            watchSeconds: {
              $sum: { $ifNull: [`$monthlyProgress.${monthKey}.watchTimeSeconds`, 0] },
            },
          },
        },
        { $match: { watchSeconds: { $gte: ACTIVE_DAY_SECONDS } } },
        {
          $group: {
            _id: '$_id.userId',
            daysActiveOver10Min: { $sum: 1 },
          },
        },
      ]),
      OttVideoView.aggregate([
        {
          $match: {
            schoolId: sid,
            userId: { $in: allUserObjectIds },
            lastViewedAt: { $gte: monthStart, $lt: monthEnd },
          },
        },
        {
          $group: {
            _id: '$userId',
            startedContentIds: { $addToSet: '$contentId' },
          },
        },
      ]),
      OttVideoView.aggregate([
        {
          $match: {
            schoolId: sid,
            userId: { $in: allUserObjectIds },
            lastViewedAt: { $gte: monthStart, $lt: monthEnd },
          },
        },
        { $sort: { lastViewedAt: -1 } },
        {
          $group: {
            _id: '$userId',
            lastWatchedAt: { $first: '$lastViewedAt' },
            lastWatchedContentId: { $first: '$contentId' },
          },
        },
      ]),
    ]);

    const rowsNeedingTitles = [...lastWatchedAgg, ...lastStreamedAgg].filter(
      (r) => !String(r.lastWatchedTitle || '').trim() && r.lastWatchedContentId,
    );
    const missingTitleIds = rowsNeedingTitles.map((r) => r.lastWatchedContentId);
    if (missingTitleIds.length) {
      const titles = await titleMapForContentIds(missingTitleIds);
      for (const row of rowsNeedingTitles) {
        row.lastWatchedTitle = titles.get(String(row.lastWatchedContentId)) || '';
      }
    }
  }

  const downloadByUser = new Map(downloadAgg.map((r) => [String(r._id), r]));
  const streamByUser = new Map(streamAgg.map((r) => [String(r._id), r]));
  const monthByUser = new Map(monthDownloadAgg.map((r) => [String(r._id), r]));
  const watchByUser = new Map(watchAgg.map((r) => [String(r._id), r]));
  const lastWatchedByUser = new Map(lastWatchedAgg.map((r) => [String(r._id), r]));
  const monthWatchByUser = new Map(monthWatchAgg.map((r) => [String(r._id), r]));
  const daysActiveByUser = new Map(
    daysActiveAgg.map((r) => [String(r._id), Number(r.daysActiveOver10Min) || 0]),
  );
  const legacyMonthWatchByUser = new Map(
    legacyMonthWatchAgg.map((r) => [String(r._id), r]),
  );
  const legacyDaysActiveByUser = new Map(
    legacyDaysActiveAgg.map((r) => [String(r._id), Number(r.daysActiveOver10Min) || 0]),
  );
  const monthStreamStartByUser = new Map(
    monthStreamStartAgg.map((r) => [String(r._id), r]),
  );
  const lastStreamedByUser = new Map(lastStreamedAgg.map((r) => [String(r._id), r]));

  const users = [];

  for (const s of students) {
    const id = String(s._id);
    const dl = downloadByUser.get(id);
    const st = streamByUser.get(id);
    const mo = monthByUser.get(id);
    const watch = watchFieldsFromAgg(
      watchByUser.get(id),
      lastWatchedByUser.get(id),
      monthWatchByUser.get(id),
      daysActiveByUser.get(id) || 0,
      legacyMonthWatchByUser.get(id),
      legacyDaysActiveByUser.get(id) || 0,
      monthStreamStartByUser.get(id),
      lastStreamedByUser.get(id),
    );
    const cls = s.assignedClass;
    users.push({
      userId: id,
      role: 'student',
      name: displayName(s),
      email: s.email || s.username || '',
      username: s.username || '',
      monthBytes: mo?.monthBytes || 0,
      monthDownloadCount: mo?.monthCount || 0,
      allTimeBytes: dl?.allTimeBytes || 0,
      allTimeDownloadCount: dl?.downloadCount || 0,
      totalStreamViews: st?.totalViews || 0,
      videosStreamed: st?.videosStreamed || 0,
      ...watch,
      lastLoginAt: s.lastLogin || null,
      assignedClass: cls
        ? {
            classNumber: cls.classNumber || '',
            section: cls.section || '',
            name: cls.name || formatClassAndSection(cls),
          }
        : null,
      classAndSection: formatClassAndSection(cls),
      subjects: [],
      products: productLabelsForAccess(s, nameByCode, schoolProductCodes),
    });
  }

  for (const t of teachers) {
    const id = String(t._id);
    const dl = downloadByUser.get(id);
    const st = streamByUser.get(id);
    const mo = monthByUser.get(id);
    const watch = watchFieldsFromAgg(
      watchByUser.get(id),
      lastWatchedByUser.get(id),
      monthWatchByUser.get(id),
      daysActiveByUser.get(id) || 0,
      legacyMonthWatchByUser.get(id),
      legacyDaysActiveByUser.get(id) || 0,
      monthStreamStartByUser.get(id),
      lastStreamedByUser.get(id),
    );
    const subjectNames = (t.subjects || [])
      .map((sub) => (typeof sub === 'object' ? sub?.name : null))
      .filter(Boolean);
    users.push({
      userId: id,
      role: 'teacher',
      name: displayName(t),
      email: t.email || t.username || '',
      username: t.username || '',
      monthBytes: mo?.monthBytes || 0,
      monthDownloadCount: mo?.monthCount || 0,
      allTimeBytes: dl?.allTimeBytes || 0,
      allTimeDownloadCount: dl?.downloadCount || 0,
      totalStreamViews: st?.totalViews || 0,
      videosStreamed: st?.videosStreamed || 0,
      ...watch,
      lastLoginAt: t.lastLogin || null,
      assignedClass: null,
      classAndSection: '',
      subjects: subjectNames,
      products: productLabelsForAccess(t, nameByCode, schoolProductCodes),
    });
  }

  users.sort((a, b) => b.monthBytes - a.monthBytes || a.name.localeCompare(b.name));

  if (schoolLogin) {
    const id = String(schoolLogin._id);
    const dl = downloadByUser.get(id);
    const st = streamByUser.get(id);
    const mo = monthByUser.get(id);
    const watch = watchFieldsFromAgg(
      watchByUser.get(id),
      lastWatchedByUser.get(id),
      monthWatchByUser.get(id),
      daysActiveByUser.get(id) || 0,
      legacyMonthWatchByUser.get(id),
      legacyDaysActiveByUser.get(id) || 0,
      monthStreamStartByUser.get(id),
      lastStreamedByUser.get(id),
    );
    // School login always leads the list so it is never buried under students.
    users.unshift({
      userId: id,
      role: 'admin',
      // Admin accounts are usually just named 'Admin' — the school name reads better.
      name: school?.name || schoolLogin.fullName || 'School login',
      email: schoolLogin.email || schoolLogin.username || '',
      username: schoolLogin.username || '',
      monthBytes: mo?.monthBytes || 0,
      monthDownloadCount: mo?.monthCount || 0,
      allTimeBytes: dl?.allTimeBytes || 0,
      allTimeDownloadCount: dl?.downloadCount || 0,
      totalStreamViews: st?.totalViews || 0,
      videosStreamed: st?.videosStreamed || 0,
      ...watch,
      lastLoginAt: schoolLogin.lastLogin || null,
      assignedClass: null,
      classAndSection: '',
      subjects: [],
      products: productLabelsForAccess(schoolLogin, nameByCode, schoolProductCodes),
    });
  }
  return users;
}

/** School admin — download + stream totals for each student and teacher. */
export async function getSchoolUsersOttUsage(adminId) {
  const admin = await User.findById(adminId).select('schoolId _id').lean();
  const schoolId = admin?.schoolId;
  if (!schoolId) {
    return { schoolId: null, users: [], monthKey: currentMonthKey() };
  }

  const monthKey = currentMonthKey();
  const users = await loadSchoolUsersOttUsageRows(schoolId, admin._id, monthKey);

  return {
    schoolId: String(schoolId),
    monthKey,
    users,
  };
}

/** Super admin — per-user download & stream usage for a school. */
export async function getSchoolUsersOttUsageBySchoolId(schoolId, opts = {}) {
  if (!schoolId || !mongoose.Types.ObjectId.isValid(String(schoolId))) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }

  const monthKey = String(opts.monthKey || currentMonthKey()).trim();
  const admin = await User.findOne({ schoolId, role: 'admin' }).select('_id').lean();
  const users = await loadSchoolUsersOttUsageRows(schoolId, admin?._id, monthKey);

  return {
    schoolId: String(schoolId),
    monthKey,
    users,
  };
}

function monthlyProgressAt(progress, monthKey) {
  const monthly = progress?.monthlyProgress;
  if (!monthKey || !monthly) return null;
  if (typeof monthly.get === 'function') return monthly.get(monthKey) || null;
  return monthly[monthKey] || null;
}

function watchLogFields(progress, monthKey) {
  const month = monthlyProgressAt(progress, monthKey);
  if (monthKey) {
    // Month was selected: never fall back to all-time totals (that leaked
    // current-month watch % into June/July/August reports).
    if (!month) {
      const inMonth = (at) => {
        if (!at) return false;
        const d = new Date(at);
        if (!Number.isFinite(d.getTime())) return false;
        return d.toISOString().slice(0, 7) === monthKey;
      };
      const streamInMonth = inMonth(progress.stream?.lastWatchedAt);
      const downloadInMonth = inMonth(progress.download?.lastWatchedAt);
      const overallInMonth = inMonth(progress.lastWatchedAt);
      if (!streamInMonth && !downloadInMonth && !overallInMonth) {
        return {
          watchMinutes: 0,
          progressPercent: 0,
          completed: false,
          lastWatchedAt: null,
        };
      }
      const seconds = Math.max(
        streamInMonth ? Number(progress.stream?.watchTimeSeconds) || 0 : 0,
        downloadInMonth ? Number(progress.download?.watchTimeSeconds) || 0 : 0,
        overallInMonth && !streamInMonth && !downloadInMonth
          ? Number(progress.watchTimeSeconds) || 0
          : 0,
      );
      const percent = Math.max(
        streamInMonth ? Number(progress.stream?.progressPercent) || 0 : 0,
        downloadInMonth ? Number(progress.download?.progressPercent) || 0 : 0,
        overallInMonth ? Number(progress.progressPercent) || 0 : 0,
      );
      return {
        watchMinutes: Math.round(seconds / 60),
        progressPercent: Math.round(percent),
        completed: percent >= 92 || !!progress.completed,
        lastWatchedAt:
          (streamInMonth && progress.stream?.lastWatchedAt) ||
          (downloadInMonth && progress.download?.lastWatchedAt) ||
          progress.lastWatchedAt ||
          null,
      };
    }
    const seconds = Number(month.watchTimeSeconds) || 0;
    let percent = Number(month.progressPercent) || 0;
    // Month had watch time but % stuck at 0 (duration unknown during stream) —
    // use best mode/overall percent so completed downloads aren't blank.
    if (seconds > 0 && percent <= 0) {
      percent = Math.max(
        Number(progress.progressPercent) || 0,
        Number(progress.stream?.progressPercent) || 0,
        Number(progress.download?.progressPercent) || 0,
      );
    }
    return {
      watchMinutes: Math.round(seconds / 60),
      progressPercent: Math.round(percent),
      completed: percent >= 92 || !!progress.completed,
      lastWatchedAt: month.lastWatchedAt || progress.lastWatchedAt || null,
    };
  }

  const seconds = Math.max(
    Number(progress.watchTimeSeconds) || 0,
    Number(progress.stream?.watchTimeSeconds) || 0,
    Number(progress.download?.watchTimeSeconds) || 0,
  );
  const percent = Math.max(
    Number(progress.progressPercent) || 0,
    Number(progress.stream?.progressPercent) || 0,
    Number(progress.download?.progressPercent) || 0,
  );
  return {
    watchMinutes: Math.round(seconds / 60),
    progressPercent: Math.round(percent),
    completed: !!progress.completed || percent >= 92,
    lastWatchedAt:
      progress.lastWatchedAt || progress.stream?.lastWatchedAt || progress.download?.lastWatchedAt || null,
  };
}

/** Super admin — one row per (user, video) watch progress for a school. */
export async function getSchoolUsersOttWatchLog(schoolId, opts = {}) {
  if (!schoolId || !mongoose.Types.ObjectId.isValid(String(schoolId))) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }

  const sid = new mongoose.Types.ObjectId(String(schoolId));
  const { adminIds } = await adminIdsForSchool(sid);
  const admin =
    opts.adminId
      ? { _id: opts.adminId }
      : adminIds[0]
        ? { _id: adminIds[0] }
        : null;

  const [students, teachers, schoolLogin] = await Promise.all([
    User.find(studentRosterFilter(sid, adminIds))
      .select('fullName username email')
      .lean(),
    admin?._id
      ? Teacher.find({ adminId: admin._id, isActive: { $ne: false } })
          .select('fullName username email')
          .lean()
      : Promise.resolve([]),
    admin?._id
      ? User.findById(admin._id).select('fullName username email').lean()
      : Promise.resolve(null),
  ]);

  const userMeta = new Map();
  if (schoolLogin?._id) {
    userMeta.set(String(schoolLogin._id), { name: displayName(schoolLogin), role: 'admin' });
  }
  for (const s of students) {
    userMeta.set(String(s._id), { name: displayName(s), role: 'student' });
  }
  for (const t of teachers) {
    userMeta.set(String(t._id), { name: displayName(t), role: 'teacher' });
  }

  const userIds = [...userMeta.keys()]
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (!userIds.length) {
    return { schoolId: String(schoolId), rows: [], monthKey: String(opts.monthKey || '').trim() || undefined };
  }

  const monthKey = String(opts.monthKey || '').trim();
  const monthScoped = /^\d{4}-\d{2}$/.test(monthKey);
  const start = monthScoped ? new Date(`${monthKey}-01T00:00:00.000Z`) : null;
  const end = monthScoped
    ? new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
    : null;
  const progressQuery = { userId: { $in: userIds } };
  const viewQuery = { userId: { $in: userIds }, schoolId: sid };
  if (monthScoped) {
    progressQuery.$or = [
      { [`monthlyProgress.${monthKey}.lastWatchedAt`]: { $exists: true } },
      // Legacy totals can be assigned only when the entire record fits in this month.
      { createdAt: { $gte: start, $lt: end }, lastWatchedAt: { $gte: start, $lt: end } },
      { 'stream.lastWatchedAt': { $gte: start, $lt: end } },
      { 'download.lastWatchedAt': { $gte: start, $lt: end } },
    ];
    viewQuery.$or = [
      { [`monthlyViews.${monthKey}.lastViewedAt`]: { $exists: true } },
      { lastViewedAt: { $gte: start, $lt: end } },
    ];
  } else {
    viewQuery.$or = [{ totalViews: { $gt: 0 } }, { lastViewedAt: { $ne: null } }];
  }

  const [progressRows, viewRows] = await Promise.all([
    OttWatchProgress.find(progressQuery).sort({ lastWatchedAt: -1 }).lean(),
    OttVideoView.find(viewQuery).sort({ lastViewedAt: -1 }).lean(),
  ]);

  const titles = await titleMapForContentIds([
    ...progressRows.map((r) => r.contentId),
    ...viewRows.map((r) => r.contentId),
  ]);

  const seen = new Set();
  const rows = [];
  for (const r of progressRows) {
    const userId = String(r.userId);
    const contentId = String(r.contentId);
    seen.add(`${userId}:${contentId}`);
    const meta = userMeta.get(userId);
    const stats = watchLogFields(r, monthScoped ? monthKey : '');
    rows.push({
      userId,
      name: meta?.name || 'User',
      role: meta?.role || 'student',
      videoTitle: r.title || titles.get(contentId) || 'Video',
      contentId,
      ...stats,
    });
  }
  for (const v of viewRows) {
    const userId = String(v.userId);
    const contentId = String(v.contentId);
    const key = `${userId}:${contentId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const meta = userMeta.get(userId);
    const monthView = monthlyProgressAt({ monthlyProgress: v.monthlyViews }, monthScoped ? monthKey : '');
    rows.push({
      userId,
      name: meta?.name || 'User',
      role: meta?.role || 'student',
      videoTitle: titles.get(contentId) || 'Video',
      contentId,
      watchMinutes: 0,
      progressPercent: 0,
      completed: false,
      lastWatchedAt: monthView?.lastViewedAt || v.lastViewedAt || null,
    });
  }

  rows.sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      String(b.lastWatchedAt || '').localeCompare(String(a.lastWatchedAt || '')),
  );

  return {
    schoolId: String(schoolId),
    monthKey: monthKey || undefined,
    rows,
  };
}
