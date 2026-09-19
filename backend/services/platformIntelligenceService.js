import User from '../models/User.js';
import School from '../models/School.js';
import Exam from '../models/Exam.js';
import ExamResult from '../models/ExamResult.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttDownload from '../models/OttDownload.js';
import OttVideoView from '../models/OttVideoView.js';
import OttDailyActivity from '../models/OttDailyActivity.js';
import PlatformRequestMinute from '../models/PlatformRequestMinute.js';
import Content from '../models/Content.js';
import {
  getOnlinePresenceSummary,
  getTodayPeakConcurrency,
  getConcurrencyTrendByMinute,
} from './platformPresenceService.js';
import {
  getConcurrentViewersSummary,
  getTodayPeakViewers,
} from './platformPlaybackService.js';
import {
  istDayStart,
  istWeekStart,
  istMonthStart,
  parseDateRange,
  measured,
  unavailable,
  formatIst,
} from './platformTime.js';

/** Active registered users: isActive !== false. Disabled accounts excluded. Soft-delete not used on User. */
const ACTIVE_USER = { isActive: { $ne: false } };

const INCLUSION_POLICY = {
  users:
    'Includes accounts with isActive != false. Excludes disabled accounts (isActive: false). Soft-deleted users are not modeled. Test accounts are not auto-excluded unless marked inactive.',
  institutions:
    'Institutions use School.isActive. Inactive institutions are counted separately.',
  online:
    'Online = authenticated presence heartbeat within last 90 seconds. Unique users by userId; sessions by (userId, sessionId). Browser tabs must share one sessionId.',
  playback:
    'Concurrent viewer = playback heartbeat status=playing within last 30 seconds. Paused/stopped excluded immediately.',
};

function envCapacity() {
  const raw = process.env.PLATFORM_VERIFIED_SAFE_CAPACITY;
  if (!raw || !String(raw).trim()) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function getUserMetrics() {
  const today = istDayStart();
  const week = istWeekStart();
  const month = istMonthStart();
  const periodLabel = 'Lifetime as of query (IST day bounds for new/active)';

  const [
    total,
    students,
    teachers,
    schoolAdmins,
    platformAdmins,
    disabled,
    newToday,
    newWeek,
    newMonth,
    dau,
    wau,
    mau,
  ] = await Promise.all([
    User.countDocuments(ACTIVE_USER),
    User.countDocuments({ ...ACTIVE_USER, role: 'student' }),
    User.countDocuments({ ...ACTIVE_USER, role: 'teacher' }),
    User.countDocuments({ ...ACTIVE_USER, role: 'admin' }),
    User.countDocuments({ ...ACTIVE_USER, role: 'super-admin' }),
    User.countDocuments({ isActive: false }),
    User.countDocuments({ ...ACTIVE_USER, createdAt: { $gte: today } }),
    User.countDocuments({ ...ACTIVE_USER, createdAt: { $gte: week } }),
    User.countDocuments({ ...ACTIVE_USER, createdAt: { $gte: month } }),
    User.countDocuments({ ...ACTIVE_USER, lastLogin: { $gte: today } }),
    User.countDocuments({ ...ACTIVE_USER, lastLogin: { $gte: week } }),
    User.countDocuments({ ...ACTIVE_USER, lastLogin: { $gte: month } }),
  ]);

  const returningUsers = await User.countDocuments({
    ...ACTIVE_USER,
    lastLogin: { $gte: today },
    createdAt: { $lt: today },
  });

  const [activeInstitutions, inactiveInstitutions, totalInstitutions] = await Promise.all([
    School.countDocuments({ isActive: { $ne: false } }),
    School.countDocuments({ isActive: false }),
    School.countDocuments({}),
  ]);

  const m = (value, definition) =>
    measured(value, {
      definition,
      source: 'Database (User/School)',
      freshness: 'aggregated',
      periodLabel,
    });

  return {
    inclusionPolicy: INCLUSION_POLICY.users,
    totalRegisteredUsers: m(total, 'Active registered users (all roles)'),
    totalStudents: m(students, 'Active users with role=student'),
    totalTeachers: m(teachers, 'Active users with role=teacher'),
    totalSchoolAdministrators: m(schoolAdmins, 'Active users with role=admin'),
    totalPlatformAdministrators: m(platformAdmins, 'Active users with role=super-admin'),
    disabledAccountsExcluded: m(disabled, 'Users with isActive=false (excluded from totals)'),
    newUsersToday: m(newToday, 'Active users created since IST midnight'),
    newUsersThisWeek: m(newWeek, 'Active users created in last 7 IST days'),
    newUsersThisMonth: m(newMonth, 'Active users created since IST month start'),
    dailyActiveUsers: m(dau, 'Active users with lastLogin since IST midnight'),
    weeklyActiveUsers: m(wau, 'Active users with lastLogin in last 7 IST days'),
    monthlyActiveUsers: m(mau, 'Active users with lastLogin since IST month start'),
    returningUsers: m(
      returningUsers,
      'Users with lastLogin today who were created before today (proxy for returning)',
    ),
    activeInstitutions: m(activeInstitutions, 'Schools with isActive != false'),
    inactiveInstitutions: m(inactiveInstitutions, 'Schools with isActive=false'),
    totalInstitutions: m(totalInstitutions, 'All School documents'),
  };
}

export async function getLivePresenceBlock() {
  const [presence, peak, trend] = await Promise.all([
    getOnlinePresenceSummary(),
    getTodayPeakConcurrency(),
    getConcurrencyTrendByMinute({ hours: 12 }),
  ]);
  const periodLabel = 'Live (90s) / Today IST for peaks';
  const m = (value, definition, freshness = 'live') =>
    measured(value, {
      definition,
      source: 'PlatformPresenceSession',
      freshness,
      periodLabel,
    });

  return {
    inclusionPolicy: INCLUSION_POLICY.online,
    usersOnlineNow: m(presence.onlineUsers, 'Distinct userIds with heartbeat < 90s'),
    activeSessionsNow: m(presence.activeSessions, 'Distinct (userId,sessionId) with heartbeat < 90s'),
    onlineStudents: m(presence.onlineByRoleUnique.students, 'Unique online students'),
    onlineTeachers: m(presence.onlineByRoleUnique.teachers, 'Unique online teachers'),
    onlineAdministrators: m(
      presence.onlineByRoleUnique.administrators,
      'Unique online school + platform administrators',
    ),
    onlineByClient: m(presence.onlineUsersByClient, 'Unique online users by client type'),
    browsingUsers: m(presence.browsingUsers, 'Unique users with activityType=browsing'),
    examinationUsers: m(presence.examinationUsers, 'Unique users with activityType=examination'),
    downloadUsers: m(presence.downloadUsers, 'Unique users with activityType=download'),
    onlineByInstitution: m(presence.byInstitution, 'Online users grouped by institutionId'),
    todaysPeakConcurrentUsers: m(peak.peakOnlineUsers, 'Max onlineUsers minute bucket today', 'aggregated'),
    peakTime: m(peak.peakTime, 'Bucket start of today’s online peak', 'aggregated'),
    concurrencyTrendByMinute: m(trend, 'Minute buckets of concurrency snapshots', 'aggregated'),
  };
}

export async function getLivePlaybackBlock() {
  const [viewers, peak] = await Promise.all([getConcurrentViewersSummary(), getTodayPeakViewers()]);
  const periodLabel = 'Live (30s) / Today IST for peaks';
  const m = (value, definition, freshness = 'live') =>
    measured(value, {
      definition,
      source: 'PlatformPlaybackSession',
      freshness,
      periodLabel,
    });

  const ott = await getOttEngagementBlock();

  return {
    inclusionPolicy: INCLUSION_POLICY.playback,
    concurrentViewersNow: m(viewers.concurrentViewers, 'Unique playing viewers < 30s'),
    uniqueConcurrentViewers: m(viewers.uniqueConcurrentViewers, 'Same as concurrent viewers (deduped)'),
    activePlaybackSessions: m(viewers.activePlaybackSessions, 'Playing sessions < 30s'),
    viewersByInstitution: m(viewers.byInstitution, 'Viewers by institution'),
    viewersByContent: m(viewers.byContent, 'Viewers by content (top 50)'),
    viewersByClient: m(viewers.byClientUniqueViewers, 'Unique viewers by client'),
    todaysPeakConcurrentViewers: m(
      peak.peakConcurrentViewers,
      'Max concurrentViewers minute bucket today',
      'aggregated',
    ),
    peakViewingTime: m(peak.peakTime, 'Bucket start of today’s viewer peak', 'aggregated'),
    playbackStarts: ott.totalVideoPlays,
    playbackFailures: unavailable('Playback failure events are not yet instrumented'),
    averageStartupTime: unavailable('Player startup time is not yet instrumented'),
    bufferingRatio: unavailable('Buffering ratio is not yet instrumented'),
    totalWatchTime: ott.totalWatchTime,
  };
}

export async function getOttEngagementBlock() {
  const periodLabel = 'All-time OTT aggregates (Mongo)';
  const [
    totalProgress,
    completed,
    uniqueViewersAgg,
    watchAgg,
    totalDownloads,
    downloadBytesAgg,
    totalStreamViewsAgg,
  ] = await Promise.all([
    OttWatchProgress.countDocuments(),
    OttWatchProgress.countDocuments({ completed: true }),
    OttWatchProgress.aggregate([{ $group: { _id: '$userId' } }, { $count: 'n' }]),
    OttWatchProgress.aggregate([
      { $group: { _id: null, seconds: { $sum: { $ifNull: ['$watchTimeSeconds', 0] } } } },
    ]),
    OttDownload.countDocuments(),
    OttDownload.aggregate([{ $group: { _id: null, bytes: { $sum: { $ifNull: ['$bytes', 0] } } } }]),
    OttVideoView.aggregate([{ $group: { _id: null, views: { $sum: '$totalViews' } } }]),
  ]);

  const uniqueViewers = uniqueViewersAgg[0]?.n || 0;
  const totalWatchSeconds = watchAgg[0]?.seconds || 0;
  const downloadedBytes = downloadBytesAgg[0]?.bytes || 0;
  const streamViews = totalStreamViewsAgg[0]?.views || 0;
  const avgWatch =
    totalProgress > 0 ? Math.round(totalWatchSeconds / totalProgress) : 0;
  const completionRate =
    totalProgress > 0 ? Math.round((completed / totalProgress) * 1000) / 10 : 0;

  const [topWatched, topDownloaded] = await Promise.all([
    OttWatchProgress.aggregate([
      { $group: { _id: '$contentId', watchSeconds: { $sum: '$watchTimeSeconds' }, viewers: { $addToSet: '$userId' } } },
      { $project: { watchSeconds: 1, viewers: { $size: '$viewers' } } },
      { $sort: { watchSeconds: -1 } },
      { $limit: 10 },
    ]),
    OttDownload.aggregate([
      { $group: { _id: '$contentId', downloads: { $sum: 1 }, bytes: { $sum: '$bytes' } } },
      { $sort: { downloads: -1 } },
      { $limit: 10 },
    ]),
  ]);

  const contentIds = [
    ...new Set([...topWatched, ...topDownloaded].map((r) => String(r._id)).filter(Boolean)),
  ];
  const titles = await Content.find({ _id: { $in: contentIds } }).select('title').lean();
  const titleById = new Map(titles.map((c) => [String(c._id), c.title]));

  const m = (value, definition) =>
    measured(value, {
      definition,
      source: 'OTT collections (OttWatchProgress/OttDownload/OttVideoView)',
      freshness: 'aggregated',
      periodLabel,
    });

  // Active vs inactive learners (OTT): lastWatchedAt windows
  const today = istDayStart();
  const week = istWeekStart();
  const activeLearnersWeek = await OttWatchProgress.distinct('userId', {
    lastWatchedAt: { $gte: week },
  });
  const students = await User.countDocuments({ ...ACTIVE_USER, role: 'student' });

  const [examCount, examResults, examCompleted] = await Promise.all([
    Exam.countDocuments({}),
    ExamResult.countDocuments({}),
    ExamResult.countDocuments({ completedAt: { $ne: null } }),
  ]);
  const examPerf = await ExamResult.aggregate([
    { $group: { _id: null, avg: { $avg: '$percentage' } } },
  ]);

  return {
    totalVideoPlays: m(streamViews || totalProgress, 'Stream view events (OttVideoView) falling back to progress rows'),
    uniqueViewers: m(uniqueViewers, 'Distinct userIds in OttWatchProgress'),
    totalWatchTime: m(totalWatchSeconds, 'Sum of watchTimeSeconds across progress rows (seconds)'),
    averageWatchTime: m(avgWatch, 'totalWatchSeconds / progress rows (seconds)'),
    completionRate: m(completionRate, 'completed progress rows / all progress rows (%)'),
    totalDownloads: m(totalDownloads, 'OttDownload rows (unique user+content)'),
    downloadedBytes: m(downloadedBytes, 'Sum of OttDownload.bytes'),
    streamedBytes: unavailable('Streamed byte delivery is not stored in application DB'),
    mostWatchedContent: m(
      topWatched.map((r) => ({
        contentId: r._id,
        title: titleById.get(String(r._id)) || 'Untitled',
        watchSeconds: r.watchSeconds,
        viewers: r.viewers,
      })),
      'Top content by summed watchTimeSeconds',
    ),
    mostDownloadedContent: m(
      topDownloaded.map((r) => ({
        contentId: r._id,
        title: titleById.get(String(r._id)) || 'Untitled',
        downloads: r.downloads,
        bytes: r.bytes,
      })),
      'Top content by download count',
    ),
    activeLearnersThisWeek: m(activeLearnersWeek.length, 'Distinct OTT watchers in last 7 IST days'),
    inactiveLearnersEstimate: m(
      Math.max(0, students - activeLearnersWeek.length),
      'Active students minus OTT watchers this week (estimate; not all students use OTT)',
    ),
    courseParticipation: unavailable('Course enrollment participation is not separately instrumented'),
    examinationParticipation: m(examResults, 'ExamResult documents (attempts)'),
    examinationCompletion: m(examCompleted, 'ExamResults with completedAt set'),
    aggregateExaminationPerformance: m(
      examPerf[0]?.avg != null ? Math.round(examPerf[0].avg * 10) / 10 : null,
      'Average ExamResult.percentage',
    ),
    totalExams: m(examCount, 'Exam documents'),
  };
}

export async function getTrafficBlock() {
  const start = istDayStart();
  const month = istMonthStart();
  const rowsToday = await PlatformRequestMinute.find({ bucketStart: { $gte: start } }).lean();
  const rowsMonth = await PlatformRequestMinute.find({ bucketStart: { $gte: month } }).lean();

  if (!rowsToday.length && !rowsMonth.length) {
    return {
      note: 'Application request telemetry is empty until PLATFORM_REQUEST_TELEMETRY=1 is enabled and traffic is observed.',
      totalApplicationRequests: unavailable('Request telemetry not instrumented or no data yet'),
      requestsPerMinute: unavailable('Request telemetry not instrumented or no data yet'),
      peakRequestsPerSecond: unavailable('Per-second peak not instrumented'),
      successfulRequests: unavailable('Request telemetry not instrumented or no data yet'),
      clientErrors: unavailable('Request telemetry not instrumented or no data yet'),
      serverErrors: unavailable('Request telemetry not instrumented or no data yet'),
      errorRate: unavailable('Request telemetry not instrumented or no data yet'),
      averageResponseTime: unavailable('Request telemetry not instrumented or no data yet'),
      p50: unavailable('Latency percentiles require telemetry samples'),
      p95: unavailable('Latency percentiles require telemetry samples'),
      p99: unavailable('Latency percentiles require telemetry samples'),
      requestBytes: unavailable('Request telemetry not instrumented or no data yet'),
      responseBytes: unavailable('Request telemetry not instrumented or no data yet'),
      dataDeliveredToday: unavailable('Delivery totals require Application Delivery analytics adapter'),
      dataDeliveredThisMonth: unavailable('Delivery totals require Application Delivery analytics adapter'),
      applicationTraffic: unavailable('Not instrumented'),
      videoStreamingTraffic: unavailable('Not instrumented at edge'),
      downloadTraffic: measured(
        null,
        {
          definition: 'Use OTT downloadedBytes as application-recorded download volume',
          source: 'OttDownload',
          freshness: 'aggregated',
          periodLabel: 'All-time download bytes (see engagement)',
        },
      ),
      imageStaticAssetTraffic: unavailable('Not instrumented'),
      cachedTraffic: unavailable('Requires Media Delivery analytics adapter'),
      originDeliveredTraffic: unavailable('Requires Media Delivery analytics adapter'),
      cacheHitPercentage: unavailable('Requires Media Delivery analytics adapter'),
      trafficByInstitution: unavailable('Not instrumented'),
      trafficByClientType: unavailable('Not instrumented'),
      trafficByGeo: unavailable('Geo not collected (privacy)'),
      mostRequestedEndpoints: unavailable('Endpoint ranking not instrumented'),
      mostConsumedContent: unavailable('See OTT engagement most-watched/downloaded'),
    };
  }

  const sum = (rows, key) => rows.reduce((a, r) => a + (r[key] || 0), 0);
  const total = sum(rowsToday, 'total');
  const ok = sum(rowsToday, 'success2xx');
  const c4 = sum(rowsToday, 'client4xx');
  const s5 = sum(rowsToday, 'server5xx');
  const sumDur = sum(rowsToday, 'sumDurationMs');
  const reqB = sum(rowsToday, 'requestBytes');
  const resB = sum(rowsToday, 'responseBytes');
  const minutes = Math.max(1, rowsToday.length);
  const allDurations = rowsToday.flatMap((r) => r.durations || []).sort((a, b) => a - b);
  const pct = (p) => {
    if (!allDurations.length) return null;
    const idx = Math.min(allDurations.length - 1, Math.floor((p / 100) * allDurations.length));
    return allDurations[idx];
  };

  const periodLabel = 'Today IST (PlatformRequestMinute)';
  const m = (value, definition) =>
    measured(value, {
      definition,
      source: 'Application Server telemetry',
      freshness: 'aggregated',
      periodLabel,
    });

  return {
    totalApplicationRequests: m(total, 'Sum of request counts in minute buckets today'),
    requestsPerMinute: m(Math.round(total / minutes), 'total / observed minutes'),
    peakRequestsPerSecond: unavailable('Per-second peak not instrumented'),
    successfulRequests: m(ok, '2xx responses today'),
    clientErrors: m(c4, '4xx responses today'),
    serverErrors: m(s5, '5xx responses today'),
    errorRate: m(total ? Math.round(((c4 + s5) / total) * 1000) / 10 : 0, '(4xx+5xx)/total %'),
    averageResponseTime: m(total ? Math.round(sumDur / total) : 0, 'Mean duration ms'),
    p50: m(pct(50), 'Approx p50 from sampled durations'),
    p95: m(pct(95), 'Approx p95 from sampled durations'),
    p99: m(pct(99), 'Approx p99 from sampled durations'),
    requestBytes: m(reqB, 'Sum request bytes today'),
    responseBytes: m(resB, 'Sum response bytes today'),
    dataDeliveredToday: m(resB, 'Proxy: response bytes today (app server only)'),
    dataDeliveredThisMonth: m(sum(rowsMonth, 'responseBytes'), 'Proxy: response bytes this month'),
    cachedTraffic: unavailable('Requires Media Delivery analytics adapter'),
    originDeliveredTraffic: unavailable('Requires Media Delivery analytics adapter'),
    cacheHitPercentage: unavailable('Requires Media Delivery analytics adapter'),
  };
}

export async function getReliabilityBlock() {
  const healthUrl = process.env.PUBLIC_HEALTH_CHECK_PATH || null;
  // Local process health only — no internal hostnames exposed
  const appOk = true;
  const periodLabel = 'Point-in-time';
  const status = (ok, definition) =>
    measured(ok ? 'operational' : 'degraded', {
      definition,
      source: 'Application Experience probes',
      freshness: 'live',
      periodLabel,
    });

  return {
    applicationExperience: {
      currentStatus: status(appOk, 'API process responding'),
      availability: unavailable('Multi-day availability % requires Platform Telemetry history'),
      responseTime: unavailable('Synthetic probe latency not configured'),
      errorOrSuccessRate: unavailable('Requires request telemetry history'),
      utilization: unavailable('Not instrumented'),
      lastUpdatedAt: new Date().toISOString(),
      lastUpdatedAtIst: formatIst(),
    },
    applicationServer: {
      currentStatus: status(appOk, 'Application Server process'),
      availability: unavailable('Not instrumented'),
      responseTime: unavailable('Not instrumented'),
      errorOrSuccessRate: unavailable('Enable PLATFORM_REQUEST_TELEMETRY=1'),
      utilization: unavailable('Not instrumented'),
      lastUpdatedAt: new Date().toISOString(),
    },
    dataServices: {
      currentStatus: measured('operational', {
        definition: 'Database connectivity assumed if this API returned',
        source: 'Data Services',
        freshness: 'live',
        periodLabel,
      }),
      availability: unavailable('Not instrumented'),
      responseTime: unavailable('Not instrumented'),
      errorOrSuccessRate: unavailable('Not instrumented'),
      utilization: unavailable('Not instrumented'),
      lastUpdatedAt: new Date().toISOString(),
    },
    mediaDelivery: {
      currentStatus: unavailable('Media Delivery health requires secure server-side adapter'),
      availability: unavailable('Not instrumented'),
      responseTime: unavailable('Not instrumented'),
      errorOrSuccessRate: unavailable('Not instrumented'),
      utilization: unavailable('Not instrumented'),
      lastUpdatedAt: new Date().toISOString(),
    },
    objectStorage: {
      currentStatus: unavailable('Object Storage health requires secure server-side adapter'),
      availability: unavailable('Not instrumented'),
      responseTime: unavailable('Not instrumented'),
      errorOrSuccessRate: unavailable('Not instrumented'),
      utilization: unavailable('Not instrumented'),
      lastUpdatedAt: new Date().toISOString(),
    },
    _meta: { healthUrlConfigured: Boolean(healthUrl) },
  };
}

export async function getCapacityBlock() {
  const [presence, viewers, peak] = await Promise.all([
    getOnlinePresenceSummary(),
    getConcurrentViewersSummary(),
    getTodayPeakConcurrency(),
  ]);
  const verified = envCapacity();
  const periodLabel = 'Live + today IST peak';
  const m = (value, definition, freshness = 'live') =>
    measured(value, {
      definition,
      source: 'Presence/Playback + config',
      freshness,
      periodLabel,
    });

  if (!verified) {
    return {
      currentConcurrentUsers: m(presence.onlineUsers, 'Online unique users now'),
      currentConcurrentViewers: m(viewers.concurrentViewers, 'Playing unique viewers now'),
      todaysPeakConcurrency: m(peak.peakOnlineUsers, 'Peak online users today', 'aggregated'),
      verifiedSafeCapacity: measured(null, {
        definition: 'Approved load-test capacity',
        source: 'PLATFORM_VERIFIED_SAFE_CAPACITY',
        freshness: 'unavailable',
        periodLabel: 'n/a',
      }),
      verifiedSafeCapacityDisplay: 'Not yet load-tested',
      currentCapacityUtilization: unavailable('Requires verified safe capacity'),
      remainingHeadroom: unavailable('Requires verified safe capacity'),
      warningThreshold: unavailable('Requires verified safe capacity'),
      criticalThreshold: unavailable('Requires verified safe capacity'),
    };
  }

  const util = Math.round((presence.onlineUsers / verified) * 1000) / 10;
  return {
    currentConcurrentUsers: m(presence.onlineUsers, 'Online unique users now'),
    currentConcurrentViewers: m(viewers.concurrentViewers, 'Playing unique viewers now'),
    todaysPeakConcurrency: m(peak.peakOnlineUsers, 'Peak online users today', 'aggregated'),
    verifiedSafeCapacity: m(verified, 'Configured PLATFORM_VERIFIED_SAFE_CAPACITY', 'aggregated'),
    verifiedSafeCapacityDisplay: verified,
    currentCapacityUtilization: m(util, 'onlineUsers / verifiedSafeCapacity %'),
    remainingHeadroom: m(Math.max(0, verified - presence.onlineUsers), 'verified - online'),
    warningThreshold: m(Math.round(verified * 0.7), '70% of verified capacity'),
    criticalThreshold: m(Math.round(verified * 0.9), '90% of verified capacity'),
  };
}

export async function getInstitutionAnalytics({ page = 1, limit = 25 } = {}) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [total, schools, presence] = await Promise.all([
    School.countDocuments({}),
    School.find({})
      .select('name schoolCode isActive createdAt')
      .sort({ name: 1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    getOnlinePresenceSummary(),
  ]);

  const onlineByInst = new Map(
    presence.byInstitution.map((r) => [String(r.institutionId || ''), r]),
  );

  const schoolIds = schools.map((s) => s._id);
  const userCounts = await User.aggregate([
    { $match: { ...ACTIVE_USER, schoolId: { $in: schoolIds } } },
    { $group: { _id: '$schoolId', users: { $sum: 1 } } },
  ]);
  const userBySchool = new Map(userCounts.map((r) => [String(r._id), r.users]));

  const downloadAgg = await OttDownload.aggregate([
    { $match: { schoolId: { $in: schoolIds } } },
    { $group: { _id: '$schoolId', downloads: { $sum: 1 }, bytes: { $sum: '$bytes' } } },
  ]);
  const dlBySchool = new Map(downloadAgg.map((r) => [String(r._id), r]));

  const watchAgg = await OttWatchProgress.aggregate([
    { $match: { schoolId: { $in: schoolIds } } },
    { $group: { _id: '$schoolId', seconds: { $sum: '$watchTimeSeconds' }, viewers: { $addToSet: '$userId' } } },
    { $project: { seconds: 1, viewers: { $size: '$viewers' } } },
  ]);
  const watchBySchool = new Map(watchAgg.map((r) => [String(r._id), r]));

  const today = istDayStart();
  const week = istWeekStart();
  const month = istMonthStart();

  const [activeToday, activeWeek, activeMonth] = await Promise.all([
    User.distinct('schoolId', { ...ACTIVE_USER, lastLogin: { $gte: today }, schoolId: { $ne: null } }),
    User.distinct('schoolId', { ...ACTIVE_USER, lastLogin: { $gte: week }, schoolId: { $ne: null } }),
    User.distinct('schoolId', { ...ACTIVE_USER, lastLogin: { $gte: month }, schoolId: { $ne: null } }),
  ]);

  const rows = schools.map((s) => {
    const id = String(s._id);
    const online = onlineByInst.get(id);
    const dl = dlBySchool.get(id);
    const w = watchBySchool.get(id);
    return {
      institutionId: s._id,
      name: s.name,
      code: s.schoolCode || '',
      isActive: s.isActive !== false,
      totalUsers: userBySchool.get(id) || 0,
      onlineUsers: online?.onlineUsers || 0,
      activeSessions: online?.sessions || 0,
      watchTimeSeconds: w?.seconds || 0,
      uniqueWatchers: w?.viewers || 0,
      downloads: dl?.downloads || 0,
      downloadedBytes: dl?.bytes || 0,
      concurrentViewers: null, // filled cheaply only on detail if needed
      examinationActivity: unavailable('Per-institution exam rollup on list is deferred; use detail APIs'),
    };
  });

  return {
    inclusionPolicy: INCLUSION_POLICY.institutions,
    totalInstitutions: total,
    activeInstitutionsToday: activeToday.filter(Boolean).length,
    activeInstitutionsThisWeek: activeWeek.filter(Boolean).length,
    activeInstitutionsThisMonth: activeMonth.filter(Boolean).length,
    page: safePage,
    limit: safeLimit,
    totalPages: Math.ceil(total / safeLimit) || 1,
    institutions: rows,
  };
}

export async function getExecutiveSnapshot() {
  const [users, presence, playback, ott, capacity, reliability] = await Promise.all([
    getUserMetrics(),
    getLivePresenceBlock(),
    getLivePlaybackBlock(),
    getOttEngagementBlock(),
    getCapacityBlock(),
    getReliabilityBlock(),
  ]);

  const dataDelivered =
    ott.downloadedBytes?.value != null
      ? {
          ...ott.downloadedBytes,
          definition: 'Application-recorded OTT download bytes (not full edge delivery)',
        }
      : unavailable('Edge delivery totals require Application Delivery adapter');

  return {
    generatedAt: new Date().toISOString(),
    generatedAtIst: formatIst(),
    reportingTimezone: 'Asia/Kolkata (IST)',
    totalUsers: users.totalRegisteredUsers,
    onlineNow: presence.usersOnlineNow,
    concurrentViewers: playback.concurrentViewersNow,
    activeToday: users.dailyActiveUsers,
    institutionsOnboarded: users.totalInstitutions,
    dataDelivered,
    availability: reliability.applicationExperience.currentStatus,
    peakConcurrency: presence.todaysPeakConcurrentUsers,
  };
}

export async function buildPlatformIntelligenceReport({ period } = {}) {
  const range = parseDateRange({ period: period || 'today' });
  const [snapshot, users, presence, playback, traffic, engagement, reliability, capacity, institutions] =
    await Promise.all([
      getExecutiveSnapshot(),
      getUserMetrics(),
      getLivePresenceBlock(),
      getLivePlaybackBlock(),
      getTrafficBlock(),
      getOttEngagementBlock(),
      getReliabilityBlock(),
      getCapacityBlock(),
      getInstitutionAnalytics({ page: 1, limit: 50 }),
    ]);

  return {
    title: 'Platform Intelligence',
    range,
    snapshot,
    users,
    presence,
    playback,
    traffic,
    engagement,
    reliability,
    capacity,
    institutions,
    metricDefinitions: {
      onlineUser: INCLUSION_POLICY.online,
      concurrentViewer: INCLUSION_POLICY.playback,
      activeUser: 'lastLogin within period (IST bounds)',
      userInclusion: INCLUSION_POLICY.users,
    },
  };
}

/** Replace mocked fields on legacy GET /analytics */
export async function getLegacyAnalyticsReplacement() {
  const users = await getUserMetrics();
  return {
    dailyActive: users.dailyActiveUsers.value,
    weeklyActive: users.weeklyActiveUsers.value,
    monthlyActive: users.monthlyActiveUsers.value,
    avgSessionTime: null,
    avgSessionTimeDisplay: 'Not instrumented',
    completionRate: null,
    completionRateDisplay: 'Not instrumented on this endpoint — see platform-intelligence/engagement',
    revenueGrowth: null,
    revenueGrowthDisplay: 'Not instrumented',
    userGrowth: null,
    userGrowthDisplay: 'Not instrumented',
    courseEngagement: null,
    courseEngagementDisplay: 'Not instrumented',
    totalUsers: users.totalRegisteredUsers.value,
    totalTeachers: users.totalTeachers.value,
    totalVideos: null,
    totalVideosDisplay: 'Use content catalog APIs',
    totalAdmins: users.totalInstitutions.value,
    definitions: {
      dailyActive: users.dailyActiveUsers.definition,
      weeklyActive: users.weeklyActiveUsers.definition,
      monthlyActive: users.monthlyActiveUsers.definition,
    },
  };
}
