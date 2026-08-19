import mongoose from 'mongoose';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttDailyActivity from '../models/OttDailyActivity.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { currentMonthKey } from './ottDownloadService.js';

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

/** All-time video-start/completion counts stay all-time (not flagged as
 * broken); watch minutes and "last watched" are scoped to the report month
 * separately, since they come from different sources below. */
function watchFieldsFromAgg(watch, lastWatched, monthWatch, daysActiveOver10Min = 0) {
  const videosStarted = Number(watch?.videosStarted) || 0;
  const videosCompleted = Number(watch?.videosCompleted) || 0;
  const monthWatchSeconds = Number(monthWatch?.watchSeconds) || 0;
  return {
    lastLoginAt: null,
    totalWatchMinutes: Math.round(monthWatchSeconds / 60),
    videosStarted,
    videosCompleted,
    completionRate: videosStarted > 0 ? Math.round((videosCompleted / videosStarted) * 100) : 0,
    lastWatchedTitle: lastWatched?.lastWatchedTitle || '',
    lastWatchedAt: lastWatched?.lastWatchedAt || null,
    daysActiveOver10Min: Number(daysActiveOver10Min) || 0,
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

  const [students, teachers, downloadAgg, streamAgg, monthDownloadAgg] = await Promise.all([
    User.find({ schoolId: sid, role: 'student', isActive: { $ne: false } })
      .select('fullName username email lastLogin assignedClass')
      .populate('assignedClass', 'classNumber section name')
      .lean(),
    adminId
      ? Teacher.find({ adminId, isActive: { $ne: false } })
          .select('fullName username email lastLogin subjects')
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
    OttVideoView.aggregate([
      { $match: { schoolId: sid } },
      {
        $group: {
          _id: '$userId',
          totalViews: { $sum: '$totalViews' },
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
  ]);

  const allUserObjectIds = [
    ...students.map((s) => s._id),
    ...teachers.map((t) => t._id),
  ];

  let watchAgg = [];
  let lastWatchedAgg = [];
  let monthWatchAgg = [];
  let daysActiveAgg = [];
  if (allUserObjectIds.length) {
    [watchAgg, lastWatchedAgg, monthWatchAgg, daysActiveAgg] = await Promise.all([
      // All-time video-start/completion counts — not report-month scoped.
      OttWatchProgress.aggregate([
        { $match: { userId: { $in: allUserObjectIds } } },
        {
          $group: {
            _id: '$userId',
            videosStarted: { $sum: 1 },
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
    ]);

    const missingTitleIds = lastWatchedAgg
      .filter((r) => !String(r.lastWatchedTitle || '').trim() && r.lastWatchedContentId)
      .map((r) => r.lastWatchedContentId);
    if (missingTitleIds.length) {
      const titles = await titleMapForContentIds(missingTitleIds);
      for (const row of lastWatchedAgg) {
        if (!String(row.lastWatchedTitle || '').trim() && row.lastWatchedContentId) {
          row.lastWatchedTitle = titles.get(String(row.lastWatchedContentId)) || '';
        }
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
    });
  }

  users.sort((a, b) => b.monthBytes - a.monthBytes || a.name.localeCompare(b.name));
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

/** Super admin — one row per (user, video) watch progress for a school. */
export async function getSchoolUsersOttWatchLog(schoolId, opts = {}) {
  if (!schoolId || !mongoose.Types.ObjectId.isValid(String(schoolId))) {
    throw Object.assign(new Error('Invalid school id'), { status: 400 });
  }

  const sid = new mongoose.Types.ObjectId(String(schoolId));
  const admin =
    opts.adminId
      ? { _id: opts.adminId }
      : await User.findOne({ schoolId: sid, role: 'admin' }).select('_id').lean();

  const [students, teachers] = await Promise.all([
    User.find({ schoolId: sid, role: 'student', isActive: { $ne: false } })
      .select('fullName username email')
      .lean(),
    admin?._id
      ? Teacher.find({ adminId: admin._id, isActive: { $ne: false } })
          .select('fullName username email')
          .lean()
      : Promise.resolve([]),
  ]);

  const userMeta = new Map();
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
  const progressQuery = { userId: { $in: userIds } };
  if (/^\d{4}-\d{2}$/.test(monthKey)) {
    const start = new Date(`${monthKey}-01T00:00:00.000Z`);
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    progressQuery.lastWatchedAt = { $gte: start, $lt: end };
  }

  const progressRows = await OttWatchProgress.find(progressQuery)
    .sort({ lastWatchedAt: -1 })
    .lean();

  const titles = await titleMapForContentIds(progressRows.map((r) => r.contentId));

  const rows = progressRows.map((r) => {
    const meta = userMeta.get(String(r.userId));
    const contentId = String(r.contentId);
    return {
      userId: String(r.userId),
      name: meta?.name || 'User',
      role: meta?.role || 'student',
      videoTitle: r.title || titles.get(contentId) || 'Video',
      contentId,
      watchMinutes: Math.round((Number(r.watchTimeSeconds) || 0) / 60),
      progressPercent: Math.round(Number(r.progressPercent) || 0),
      completed: !!r.completed,
      lastWatchedAt: r.lastWatchedAt || null,
    };
  });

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
