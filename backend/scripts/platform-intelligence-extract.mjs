/**
 * One-off: extract verified platform metrics for client intelligence report.
 * Does not invent values. Writes JSON only.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.join(__dirname, '..', '..', 'reports', 'platform-intelligence-data.json');

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI missing');
  process.exit(1);
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function istParts(d = new Date()) {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    y: ist.getUTCFullYear(),
    m: ist.getUTCMonth() + 1,
    d: ist.getUTCDate(),
    h: ist.getUTCHours(),
    min: ist.getUTCMinutes(),
    sec: ist.getUTCSeconds(),
  };
}

function istDayStart(y, m, d) {
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - IST_OFFSET_MS);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function dayKeyFromParts(p) {
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

function bytesToGB(b) {
  if (b == null) return null;
  return Math.round((b / 1024 ** 3) * 1000) / 1000;
}

function secToHours(s) {
  if (s == null) return null;
  return Math.round((s / 3600) * 100) / 100;
}

await mongoose.connect(uri, { serverSelectionTimeoutMS: 25000 });
const db = mongoose.connection.db;

const now = new Date();
const p = istParts(now);
const todayIstKey = dayKeyFromParts(p);
const monthKey = `${p.y}-${pad(p.m)}`;
const startToday = istDayStart(p.y, p.m, p.d);
const startWeek = new Date(startToday.getTime() - 6 * 86400000);
const startMonth = istDayStart(p.y, p.m, 1);

const weekKeys = [];
for (let i = 0; i < 7; i++) {
  const t = new Date(now.getTime() + IST_OFFSET_MS - i * 86400000);
  weekKeys.push(
    `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`,
  );
}

const users = db.collection('users');
const schools = db.collection('schools');
const teachers = db.collection('teachers');
const authSessions = db.collection('authsessions');
const userSessions = db.collection('usersessions');
const ottDaily = db.collection('ottdailyactivities');
const ottDownloads = db.collection('ottdownloads');
const ottWatch = db.collection('ottwatchprogresses');
const ottViews = db.collection('ottvideoviews');
const examResults = db.collection('examresults');
const exams = db.collection('exams');
const videos = db.collection('videos');
const contents = db.collection('contents');
const learningPaths = db.collection('learningpaths');
const pushDevices = db.collection('push_devices');

// Discover actual collection names (mongoose pluralization varies)
const collNames = (await db.listCollections().toArray()).map((c) => c.name);
const pick = (...candidates) => candidates.find((n) => collNames.includes(n));

const C = {
  users: pick('users') || 'users',
  schools: pick('schools') || 'schools',
  teachers: pick('teachers') || 'teachers',
  authSessions: pick('authsessions', 'authsession') || 'authsessions',
  userSessions: pick('usersessions', 'usersession') || 'usersessions',
  ottDaily: pick('ottdailyactivities', 'ottdailyactivity') || 'ottdailyactivities',
  ottDownloads: pick('ottdownloads', 'ottdownload') || 'ottdownloads',
  ottWatch: pick('ottwatchprogresses', 'ottwatchprogress') || 'ottwatchprogresses',
  ottViews: pick('ottvideoviews', 'ottvideoview') || 'ottvideoviews',
  examResults: pick('examresults', 'examresult') || 'examresults',
  exams: pick('exams') || 'exams',
  videos: pick('videos') || 'videos',
  contents: pick('contents') || 'contents',
  learningPaths: pick('learningpaths', 'learningpath') || 'learningpaths',
  pushDevices: pick('push_devices', 'pushdevices') || 'push_devices',
};

const col = (name) => db.collection(C[name] || name);

const [
  totalUsers,
  byRole,
  teachersCount,
  schoolsCount,
  schoolsActive,
  newToday,
  newWeek,
  newMonth,
  loginDau,
  loginWau,
  loginMau,
  authSessionCount,
  sessionsToday,
  sessionsWeek,
  sessionsMonth,
  sessionDur,
  ottDauIds,
  ottWauIds,
  ottMauIds,
  ottWatchToday,
  ottWatchMonth,
  downloadsToday,
  downloadsMonth,
  downloadsAll,
  watchProgressAgg,
  streamViewsAgg,
  examAttemptsToday,
  examAttemptsMonth,
  examAttemptsAll,
  uniqueExamUsersMonth,
  totalExams,
  totalVideos,
  totalContents,
  totalLearningPaths,
  pushByPlatform,
  topContentWatch,
  topContentDownload,
  usersBySchool,
  schoolDocs,
  schoolDownloads,
  schoolWatch,
  schoolExamMonth,
  returningToday,
  returningWeek,
  returningMonth,
  newActiveToday,
  newActiveWeek,
  newActiveMonth,
  loginByRoleToday,
  learningPathProgressCount,
] = await Promise.all([
  col('users').countDocuments({}),
  col('users').aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]).toArray(),
  col('teachers').countDocuments({}),
  col('schools').countDocuments({}),
  col('schools').countDocuments({ $or: [{ isActive: true }, { isActive: { $exists: false } }] }),
  col('users').countDocuments({ createdAt: { $gte: startToday } }),
  col('users').countDocuments({ createdAt: { $gte: startWeek } }),
  col('users').countDocuments({ createdAt: { $gte: startMonth } }),
  col('users').countDocuments({ lastLogin: { $gte: startToday } }),
  col('users').countDocuments({ lastLogin: { $gte: startWeek } }),
  col('users').countDocuments({ lastLogin: { $gte: startMonth } }),
  col('authSessions').countDocuments({}),
  col('userSessions').countDocuments({ date: todayIstKey }),
  col('userSessions').countDocuments({ date: { $in: weekKeys } }),
  col('userSessions').countDocuments({ date: { $regex: `^${monthKey}` } }),
  col('userSessions')
    .aggregate([
      { $match: { date: { $regex: `^${monthKey}` }, duration: { $gt: 0 } } },
      { $group: { _id: null, totalMin: { $sum: '$duration' }, n: { $sum: 1 }, avg: { $avg: '$duration' } } },
    ])
    .toArray(),
  col('ottDaily').distinct('userId', { dayKey: todayIstKey }),
  col('ottDaily').distinct('userId', { dayKey: { $in: weekKeys } }),
  col('ottDaily').distinct('userId', { dayKey: { $regex: `^${monthKey}` } }),
  col('ottDaily')
    .aggregate([
      { $match: { dayKey: todayIstKey } },
      { $group: { _id: null, watchSeconds: { $sum: '$watchSeconds' }, users: { $addToSet: '$userId' } } },
    ])
    .toArray(),
  col('ottDaily')
    .aggregate([
      { $match: { dayKey: { $regex: `^${monthKey}` } } },
      { $group: { _id: null, watchSeconds: { $sum: '$watchSeconds' }, users: { $addToSet: '$userId' } } },
    ])
    .toArray(),
  col('ottDownloads')
    .aggregate([
      { $match: { createdAt: { $gte: startToday } } },
      { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$bytes' }, users: { $addToSet: '$userId' } } },
    ])
    .toArray(),
  col('ottDownloads')
    .aggregate([
      { $match: { monthKey } },
      { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$bytes' }, users: { $addToSet: '$userId' } } },
    ])
    .toArray(),
  col('ottDownloads')
    .aggregate([{ $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: '$bytes' } } }])
    .toArray(),
  col('ottWatch')
    .aggregate([
      {
        $group: {
          _id: null,
          plays: { $sum: 1 },
          uniqueUsers: { $addToSet: '$userId' },
          watchSeconds: { $sum: '$watchTimeSeconds' },
          completed: { $sum: { $cond: ['$completed', 1, 0] } },
          avgProgress: { $avg: '$progressPercent' },
        },
      },
    ])
    .toArray(),
  col('ottViews')
    .aggregate([
      {
        $group: {
          _id: null,
          totalViews: { $sum: '$totalViews' },
          uniqueUsers: { $addToSet: '$userId' },
          rows: { $sum: 1 },
        },
      },
    ])
    .toArray(),
  col('examResults').countDocuments({ createdAt: { $gte: startToday } }),
  col('examResults').countDocuments({ createdAt: { $gte: startMonth } }),
  col('examResults').countDocuments({}),
  col('examResults').distinct('userId', { createdAt: { $gte: startMonth } }),
  col('exams').countDocuments({}),
  col('videos').countDocuments({}),
  col('contents').countDocuments({}),
  col('learningPaths').countDocuments({}),
  col('pushDevices')
    .aggregate([{ $group: { _id: '$platform', n: { $sum: 1 }, users: { $addToSet: '$userId' } } }])
    .toArray(),
  col('ottWatch')
    .aggregate([
      {
        $group: {
          _id: { contentId: '$contentId', title: '$title' },
          watchSeconds: { $sum: '$watchTimeSeconds' },
          viewers: { $addToSet: '$userId' },
          plays: { $sum: 1 },
        },
      },
      { $sort: { watchSeconds: -1 } },
      { $limit: 10 },
    ])
    .toArray(),
  col('ottDownloads')
    .aggregate([
      {
        $group: {
          _id: { contentId: '$contentId', title: '$title' },
          bytes: { $sum: '$bytes' },
          n: { $sum: 1 },
          users: { $addToSet: '$userId' },
        },
      },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ])
    .toArray(),
  col('users')
    .aggregate([
      { $match: { schoolId: { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$schoolId',
          total: { $sum: 1 },
          students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
          teachers: { $sum: { $cond: [{ $eq: ['$role', 'teacher'] }, 1, 0] } },
          admins: { $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] } },
          activeMonth: {
            $sum: { $cond: [{ $gte: ['$lastLogin', startMonth] }, 1, 0] },
          },
          activeToday: {
            $sum: { $cond: [{ $gte: ['$lastLogin', startToday] }, 1, 0] },
          },
        },
      },
    ])
    .toArray(),
  col('schools')
    .find({}, { projection: { name: 1, schoolCode: 1, isActive: 1, createdAt: 1 } })
    .toArray(),
  col('ottDownloads')
    .aggregate([
      { $match: { monthKey } },
      {
        $group: {
          _id: '$schoolId',
          downloads: { $sum: 1 },
          bytes: { $sum: '$bytes' },
          users: { $addToSet: '$userId' },
        },
      },
    ])
    .toArray(),
  col('ottDaily')
    .aggregate([
      { $match: { dayKey: { $regex: `^${monthKey}` } } },
      {
        $group: {
          _id: '$schoolId',
          watchSeconds: { $sum: '$watchSeconds' },
          users: { $addToSet: '$userId' },
        },
      },
    ])
    .toArray(),
  col('examResults')
    .aggregate([
      { $match: { createdAt: { $gte: startMonth } } },
      {
        $group: {
          _id: '$adminId',
          attempts: { $sum: 1 },
          users: { $addToSet: '$userId' },
        },
      },
    ])
    .toArray(),
  col('users').countDocuments({
    lastLogin: { $gte: startToday },
    createdAt: { $lt: startToday },
  }),
  col('users').countDocuments({
    lastLogin: { $gte: startWeek },
    createdAt: { $lt: startWeek },
  }),
  col('users').countDocuments({
    lastLogin: { $gte: startMonth },
    createdAt: { $lt: startMonth },
  }),
  col('users').countDocuments({
    lastLogin: { $gte: startToday },
    createdAt: { $gte: startToday },
  }),
  col('users').countDocuments({
    lastLogin: { $gte: startWeek },
    createdAt: { $gte: startWeek },
  }),
  col('users').countDocuments({
    lastLogin: { $gte: startMonth },
    createdAt: { $gte: startMonth },
  }),
  col('users')
    .aggregate([
      { $match: { lastLogin: { $gte: startToday } } },
      { $group: { _id: '$role', n: { $sum: 1 } } },
    ])
    .toArray(),
  (async () => {
    const name = pick('userprogresses', 'userprogress', 'studentvideochapterprogresses');
    if (!name) return 0;
    return db.collection(name).countDocuments({});
  })(),
]);

const roleMap = Object.fromEntries(byRole.map((r) => [r._id, r.n]));
const watchProg = watchProgressAgg[0] || null;
const streamAgg = streamViewsAgg[0] || null;
const dlToday = downloadsToday[0] || null;
const dlMonth = downloadsMonth[0] || null;
const dlAll = downloadsAll[0] || null;
const wToday = ottWatchToday[0] || null;
const wMonth = ottWatchMonth[0] || null;
const sess = sessionDur[0] || null;

const schoolById = Object.fromEntries(
  schoolDocs.map((s) => [String(s._id), s]),
);
const usersSchoolMap = Object.fromEntries(
  usersBySchool.map((r) => [String(r._id), r]),
);
const dlSchoolMap = Object.fromEntries(
  schoolDownloads.map((r) => [String(r._id), r]),
);
const watchSchoolMap = Object.fromEntries(
  schoolWatch.map((r) => [String(r._id), r]),
);

// Active institutions this month: login activity or OTT activity
const activeInstitutionIds = new Set([
  ...usersBySchool.filter((r) => r.activeMonth > 0).map((r) => String(r._id)),
  ...schoolDownloads.map((r) => String(r._id)),
  ...schoolWatch.map((r) => String(r._id)),
]);

const institutionRows = schoolDocs
  .map((s) => {
    const id = String(s._id);
    const u = usersSchoolMap[id] || {
      total: 0,
      students: 0,
      teachers: 0,
      admins: 0,
      activeMonth: 0,
      activeToday: 0,
    };
    const dl = dlSchoolMap[id];
    const w = watchSchoolMap[id];
    return {
      name: s.name || 'Institution',
      code: s.schoolCode || '',
      users: u.total,
      students: u.students,
      teachers: u.teachers,
      activeUsersMonth: u.activeMonth,
      activeUsersToday: u.activeToday,
      downloadsMonth: dl?.downloads || 0,
      downloadGbMonth: bytesToGB(dl?.bytes || 0),
      watchHoursMonth: secToHours(w?.watchSeconds || 0),
      ottActiveUsersMonth: w?.users?.length || 0,
    };
  })
  .sort((a, b) => b.activeUsersMonth - a.activeUsersMonth || b.users - a.users);

const mostActive = institutionRows
  .filter((r) => r.activeUsersMonth > 0 || r.downloadsMonth > 0 || r.watchHoursMonth > 0)
  .slice(0, 15);

const out = {
  meta: {
    title: 'Vishwam LMS – Platform Intelligence Report',
    timezone: 'Asia/Kolkata (IST)',
    reportingDayIst: todayIstKey,
    reportingMonthIst: monthKey,
    reportingWeekIst: weekKeys,
    generatedAtUtc: now.toISOString(),
    generatedAtIst: `${todayIstKey} ${pad(p.h)}:${pad(p.min)}:${pad(p.sec)} IST`,
    lastDataUpdateIst: `${todayIstKey} ${pad(p.h)}:${pad(p.min)} IST`,
    collectionsResolved: C,
    collectionsPresent: collNames.filter((n) =>
      /user|school|ott|exam|auth|push|content|video|learning|teacher/i.test(n),
    ),
  },
  executive: {
    totalRegisteredUsers: totalUsers,
    students: roleMap.student || 0,
    teachers: Math.max(roleMap.teacher || 0, teachersCount),
    teachersInUserCollection: roleMap.teacher || 0,
    teachersInTeacherCollection: teachersCount,
    administrators: roleMap.admin || 0,
    superAdministrators: roleMap['super-admin'] || 0,
    institutions: schoolsCount,
    institutionsActiveFlag: schoolsActive,
    authSessionsRegistered: authSessionCount,
    activeUsersTodayLogin: loginDau,
    sessionsTodayStudy: sessionsToday,
    dataDeliveredTodayGb: bytesToGB(dlToday?.bytes || 0),
    dataDeliveredMonthGb: bytesToGB(dlMonth?.bytes || 0),
  },
  audience: {
    newUsersToday: newToday,
    newUsersWeek: newWeek,
    newUsersMonth: newMonth,
    loginDau,
    loginWau,
    loginMau,
    ottDau: ottDauIds.length,
    ottWau: ottWauIds.length,
    ottMau: ottMauIds.length,
    returningUsersToday: returningToday,
    returningUsersWeek: returningWeek,
    returningUsersMonth: returningMonth,
    newUsersAlsoActiveToday: newActiveToday,
    newUsersAlsoActiveWeek: newActiveWeek,
    newUsersAlsoActiveMonth: newActiveMonth,
    loginByRoleToday: Object.fromEntries(loginByRoleToday.map((r) => [r._id || 'unknown', r.n])),
  },
  engagement: {
    studySessionsToday: sessionsToday,
    studySessionsWeek: sessionsWeek,
    studySessionsMonth: sessionsMonth,
    avgSessionDurationMinutesMonth: sess ? Math.round(sess.avg * 10) / 10 : null,
    totalSessionMinutesMonth: sess?.totalMin || 0,
    learningPaths: totalLearningPaths,
    learningPathProgressRecords: learningPathProgressCount,
    catalogVideos: totalVideos,
    catalogContents: totalContents,
    videoPlayRecords: watchProg?.plays || 0,
    uniqueViewersAllTime: watchProg?.uniqueUsers?.length || 0,
    totalWatchHoursAllTime: secToHours(watchProg?.watchSeconds || 0),
    avgWatchHoursPerViewer:
      watchProg?.uniqueUsers?.length > 0
        ? secToHours((watchProg.watchSeconds || 0) / watchProg.uniqueUsers.length)
        : null,
    completedVideoRecords: watchProg?.completed || 0,
    videoCompletionRatePct: watchProg?.plays
      ? Math.round((watchProg.completed / watchProg.plays) * 1000) / 10
      : null,
    avgProgressPercent: watchProg ? Math.round(watchProg.avgProgress * 10) / 10 : null,
    streamViewsTotal: streamAgg?.totalViews || 0,
    streamUniqueUsers: streamAgg?.uniqueUsers?.length || 0,
    downloadsToday: dlToday?.n || 0,
    downloadsMonth: dlMonth?.n || 0,
    downloadsAllTime: dlAll?.n || 0,
    downloadUsersMonth: dlMonth?.users?.length || 0,
    watchHoursToday: secToHours(wToday?.watchSeconds || 0),
    watchHoursMonth: secToHours(wMonth?.watchSeconds || 0),
    examAttemptsToday: examAttemptsToday,
    examAttemptsMonth: examAttemptsMonth,
    examAttemptsAllTime: examAttemptsAll,
    examUniqueParticipantsMonth: Array.isArray(uniqueExamUsersMonth)
      ? uniqueExamUsersMonth.length
      : 0,
    examsInCatalog: totalExams,
    activeInstitutionsMonth: activeInstitutionIds.size,
    mostActiveInstitutions: mostActive,
    registeredPushDevicesByPlatform: pushByPlatform.map((x) => ({
      platform: x._id || 'unknown',
      devices: x.n,
      users: x.users.length,
    })),
  },
  mediaDelivery: {
    downloadBytesToday: dlToday?.bytes || 0,
    downloadBytesMonth: dlMonth?.bytes || 0,
    downloadBytesAllTime: dlAll?.bytes || 0,
    downloadGbToday: bytesToGB(dlToday?.bytes || 0),
    downloadGbMonth: bytesToGB(dlMonth?.bytes || 0),
    downloadGbAllTime: bytesToGB(dlAll?.bytes || 0),
    topWatchedContent: topContentWatch.map((r) => ({
      title: (r._id?.title || 'Untitled').slice(0, 120),
      watchHours: secToHours(r.watchSeconds),
      uniqueViewers: r.viewers.length,
      playRecords: r.plays,
    })),
    topDownloadedContent: topContentDownload.map((r) => ({
      title: (r._id?.title || 'Untitled').slice(0, 120),
      downloads: r.n,
      gb: bytesToGB(r.bytes),
      uniqueUsers: r.users.length,
    })),
    trafficByInstitutionMonth: institutionRows
      .filter((r) => r.downloadsMonth > 0 || r.watchHoursMonth > 0)
      .map((r) => ({
        name: r.name,
        downloadGb: r.downloadGbMonth,
        downloads: r.downloadsMonth,
        watchHours: r.watchHoursMonth,
      }))
      .sort((a, b) => b.downloadGb - a.downloadGb)
      .slice(0, 20),
  },
  institutions: {
    total: schoolsCount,
    activeThisMonth: activeInstitutionIds.size,
    rows: institutionRows,
  },
  unavailable: {
    usersOnlineNow: 'Not available for this reporting period',
    concurrentUsers: 'Not available for this reporting period',
    concurrentVideoViewers: 'Not available for this reporting period',
    peakConcurrency: 'Not available for this reporting period',
    peakConcurrencyTime: 'Not available for this reporting period',
    platformAvailabilityTelemetry: 'Not available for this reporting period',
    currentBrowsingUsers: 'Not available for this reporting period',
    currentVideoViewers: 'Not available for this reporting period',
    currentExaminationUsers: 'Not available for this reporting period',
    currentDownloadsInProgress: 'Not available for this reporting period',
    concurrencyTrend: 'Not available for this reporting period',
    totalApplicationRequests: 'Not available for this reporting period',
    videoStreamingTrafficBytes: 'Not available for this reporting period',
    applicationStaticAssetTraffic: 'Not available for this reporting period',
    cacheHitPercentage: 'Not available for this reporting period',
    cachedVersusOriginTraffic: 'Not available for this reporting period',
    peakRequestsPerSecond: 'Not available for this reporting period',
    averageResponseTime: 'Not available for this reporting period',
    p95ResponseTime: 'Not available for this reporting period',
    successfulRequestPercentage: 'Not available for this reporting period',
    errorRate: 'Not available for this reporting period',
    playbackSuccessPercentage: 'Not available for this reporting period',
    videoStartupTime: 'Not available for this reporting period',
    bufferingRate: 'Not available for this reporting period',
    failedPlaybackCount: 'Not available for this reporting period',
    failedDownloadCount: 'Not available for this reporting period',
    onlineUsersByRoleLive: 'Not available for this reporting period',
    onlineUsersByChannelLive: 'Not available for this reporting period',
    liveChannelSplitWebMobileTvDesktop: 'Not available for this reporting period',
    capacityVerifiedSafe: 'Capacity pending validation',
    capacityUtilization: 'Capacity pending validation',
    remainingHeadroom: 'Capacity pending validation',
    warningCriticalThresholds: 'Capacity pending validation',
  },
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log('Wrote', outPath);
console.log(
  JSON.stringify(
    {
      users: totalUsers,
      schools: schoolsCount,
      loginDau,
      ottDau: ottDauIds.length,
      downloadsMonth: dlMonth?.n || 0,
      collections: C,
    },
    null,
    2,
  ),
);

await mongoose.disconnect();
