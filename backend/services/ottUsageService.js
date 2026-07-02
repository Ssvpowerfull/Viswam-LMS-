import mongoose from 'mongoose';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import Content from '../models/Content.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { currentMonthKey } from './ottDownloadService.js';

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

function mapStreamRow(row, titles) {
  const contentId = String(row.contentId);
  const viewsUsed = Number(row.totalViews) || 0;
  const maxViews = row.maxViews ?? null;
  return {
    contentId,
    title: titles.get(contentId) || 'Video',
    viewsUsed,
    maxViews,
    viewsRemaining: maxViews != null ? Math.max(0, maxViews - viewsUsed) : null,
    lastViewedAt: row.lastViewedAt || null,
  };
}

/** Attach per-video stream view counts to OTT catalog rows. */
export async function attachStreamViewStatsToCatalog(userId, items = []) {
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
    const viewsUsed = Number(row?.totalViews) || 0;
    const maxViews = row?.maxViews ?? null;
    return {
      ...item,
      viewsUsed,
      maxViews,
      viewsRemaining: maxViews != null ? Math.max(0, maxViews - viewsUsed) : null,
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
      maxViewsPerVideo: quota?.maxVideoViews ?? null,
      totalViews: streamRows.reduce((sum, r) => sum + (Number(r.totalViews) || 0), 0),
      count: streamRows.length,
      items: streamRows.map((r) => mapStreamRow(r, titles)),
    },
  };
}

function displayName(row) {
  return row?.fullName || row?.username || row?.email || 'User';
}

async function loadSchoolUsersOttUsageRows(schoolId, adminId, monthKey) {
  const sid = new mongoose.Types.ObjectId(String(schoolId));

  const [students, teachers, downloadAgg, streamAgg, monthDownloadAgg] = await Promise.all([
    User.find({ schoolId: sid, role: 'student', isActive: { $ne: false } })
      .select('fullName username email')
      .lean(),
    adminId
      ? Teacher.find({ adminId, isActive: { $ne: false } })
          .select('fullName username email')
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

  const downloadByUser = new Map(downloadAgg.map((r) => [String(r._id), r]));
  const streamByUser = new Map(streamAgg.map((r) => [String(r._id), r]));
  const monthByUser = new Map(monthDownloadAgg.map((r) => [String(r._id), r]));

  const users = [];

  for (const s of students) {
    const id = String(s._id);
    const dl = downloadByUser.get(id);
    const st = streamByUser.get(id);
    const mo = monthByUser.get(id);
    users.push({
      userId: id,
      role: 'student',
      name: displayName(s),
      email: s.email || s.username || '',
      monthBytes: mo?.monthBytes || 0,
      monthDownloadCount: mo?.monthCount || 0,
      allTimeBytes: dl?.allTimeBytes || 0,
      allTimeDownloadCount: dl?.downloadCount || 0,
      totalStreamViews: st?.totalViews || 0,
      videosStreamed: st?.videosStreamed || 0,
    });
  }

  for (const t of teachers) {
    const id = String(t._id);
    const dl = downloadByUser.get(id);
    const st = streamByUser.get(id);
    const mo = monthByUser.get(id);
    users.push({
      userId: id,
      role: 'teacher',
      name: displayName(t),
      email: t.email || t.username || '',
      monthBytes: mo?.monthBytes || 0,
      monthDownloadCount: mo?.monthCount || 0,
      allTimeBytes: dl?.allTimeBytes || 0,
      allTimeDownloadCount: dl?.downloadCount || 0,
      totalStreamViews: st?.totalViews || 0,
      videosStreamed: st?.videosStreamed || 0,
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
