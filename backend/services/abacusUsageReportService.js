import mongoose from 'mongoose';
import ModuleDailyUsage from '../models/ModuleDailyUsage.js';
import AbacusPracticeResult from '../models/AbacusPracticeResult.js';
import OttDailyActivity from '../models/OttDailyActivity.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import School from '../models/School.js';
import { adminIdsForSchool, studentRosterFilter } from '../utils/accountSchool.js';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';
import { formatDuration, resolveDayRange } from '../utils/moduleUsageTime.js';
import { utcRangeForDayKey } from './loginEventService.js';

const ABACUS_MODULES = ['abacus', 'abacus-digital', 'abacus-physical'];

function blankActivity() {
  return {
    digitalSeconds: 0,
    physicalSeconds: 0,
    otherSeconds: 0,
    digitalSessionCount: 0,
    physicalSessionCount: 0,
    mobileSeconds: 0,
    desktopSeconds: 0,
    webSeconds: 0,
    lastActiveAt: null,
  };
}

function addActivity(bucket, row) {
  const seconds = Math.max(0, Number(row.seconds) || 0);
  const sessions = Math.max(0, Number(row.sessions) || 0);
  if (row.moduleId === 'abacus-digital') {
    bucket.digitalSeconds += seconds;
    bucket.digitalSessionCount += sessions;
  } else if (row.moduleId === 'abacus-physical') {
    bucket.physicalSeconds += seconds;
    bucket.physicalSessionCount += sessions;
  } else {
    bucket.otherSeconds += seconds;
  }
  bucket.mobileSeconds += Math.max(0, Number(row.mobile) || 0);
  bucket.desktopSeconds += Math.max(0, Number(row.desktop) || 0);
  bucket.webSeconds += Math.max(0, Number(row.web) || 0);
  const ended = row.lastEndedAt ? new Date(row.lastEndedAt) : null;
  if (ended && (!bucket.lastActiveAt || ended > bucket.lastActiveAt)) bucket.lastActiveAt = ended;
}

function practiceKind(mode) {
  return String(mode || '') === 'physical-practice' ? 'physical' : 'digital';
}

/** Local report days can start on the previous UTC day (Asia/Kolkata). */
function previousDayKey(dayKey) {
  const [year, month, day] = String(dayKey || '').split('-').map(Number);
  if (!year || !month || !day) return dayKey;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

async function tutorialSecondsByUser(userIds, from, to) {
  if (!userIds.length) return new Map();
  const rows = await OttDailyActivity.aggregate([
    {
      $match: {
        userId: { $in: userIds },
        dayKey: { $gte: previousDayKey(from), $lte: to },
        tutorialWatchByDay: { $exists: true },
      },
    },
    {
      $project: {
        userId: 1,
        days: { $objectToArray: { $ifNull: ['$tutorialWatchByDay', {}] } },
      },
    },
    { $unwind: '$days' },
    { $match: { 'days.k': { $gte: from, $lte: to } } },
    { $group: { _id: '$userId', seconds: { $sum: '$days.v' } } },
  ]);
  const byUser = new Map();
  for (const row of rows) {
    const userId = String(row._id || '');
    if (!userId) continue;
    byUser.set(userId, Math.max(0, Number(row.seconds) || 0));
  }
  return byUser;
}

function latestPractice(row) {
  if (!row) return null;
  return {
    mode: row.mode || 'practice',
    category: row.category || '',
    levelName: row.levelName || '',
    score: Number(row.score) || 0,
    total: Number(row.total) || 0,
    timeTakenSeconds: row.timeTaken == null ? null : Number(row.timeTaken) || 0,
    at: row.createdAt || null,
  };
}

/**
 * School roster with Abacus active time (digital practice, physical practice,
 * and tutorial video watch time) and finished practice attempts in the same date range.
 */
export async function getAbacusSchoolReport({ schoolId, from, to } = {}) {
  const range = resolveDayRange(from, to, DEFAULT_MODULE_USAGE_TIMEZONE);
  const sid = mongoose.Types.ObjectId.isValid(String(schoolId || ''))
    ? new mongoose.Types.ObjectId(String(schoolId))
    : null;
  const school = sid ? await School.findById(sid).select('name schoolCode').lean() : null;
  if (!school) {
    const error = new Error('Choose a school');
    error.status = 400;
    throw error;
  }

  const { adminIds } = await adminIdsForSchool(sid);
  const [students, teachers] = await Promise.all([
    User.find(studentRosterFilter(sid, adminIds))
      .select('fullName username email')
      .lean(),
    adminIds.length
      ? Teacher.find({ adminId: { $in: adminIds }, isActive: { $ne: false } })
          .select('fullName username email')
          .lean()
      : Promise.resolve([]),
  ]);

  const roster = [
    ...students.map((row) => ({ ...row, role: 'student' })),
    ...teachers.map((row) => ({ ...row, role: 'teacher' })),
  ];
  const rosterIds = roster.map((row) => row._id).filter(Boolean);

  const start = utcRangeForDayKey(range.from).start;
  const end = utcRangeForDayKey(range.to).end;
  const activityMatch = {
    moduleId: { $in: ABACUS_MODULES },
    dayKey: { $gte: range.from, $lte: range.to },
    $or: [
      { schoolId: sid },
      ...(adminIds.length ? [{ adminId: { $in: adminIds }, schoolId: null }] : []),
      ...(rosterIds.length ? [{ userId: { $in: rosterIds } }] : []),
    ],
  };

  const [activityRows, practiceRows, tutorialByUser] = await Promise.all([
    ModuleDailyUsage.aggregate([
      { $match: activityMatch },
      {
        $group: {
          _id: { userId: '$userId', moduleId: '$moduleId' },
          seconds: { $sum: '$totalActiveSeconds' },
          mobile: { $sum: '$platformSeconds.mobile' },
          desktop: { $sum: '$platformSeconds.desktop' },
          web: { $sum: '$platformSeconds.web' },
          sessions: { $sum: '$sessionCount' },
          lastEndedAt: { $max: '$lastEndedAt' },
        },
      },
    ]),
    rosterIds.length
      ? AbacusPracticeResult.find({
          userId: { $in: rosterIds },
          createdAt: { $gte: start, $lt: end },
        })
          .sort({ createdAt: -1 })
          .select('userId mode category levelName score total timeTaken createdAt')
          .lean()
      : Promise.resolve([]),
    tutorialSecondsByUser(rosterIds, range.from, range.to),
  ]);

  const activityByUser = new Map();
  for (const row of activityRows) {
    const userId = String(row._id?.userId || '');
    if (!userId) continue;
    if (!activityByUser.has(userId)) activityByUser.set(userId, blankActivity());
    addActivity(activityByUser.get(userId), {
      moduleId: row._id.moduleId,
      seconds: row.seconds,
      sessions: row.sessions,
      mobile: row.mobile,
      desktop: row.desktop,
      web: row.web,
      lastEndedAt: row.lastEndedAt,
    });
  }

  const practiceByUser = new Map();
  for (const row of practiceRows) {
    const userId = String(row.userId || '');
    if (!userId) continue;
    if (!practiceByUser.has(userId)) {
      practiceByUser.set(userId, {
        digitalAttempts: 0,
        physicalAttempts: 0,
        digitalLatest: null,
        physicalLatest: null,
      });
    }
    const bucket = practiceByUser.get(userId);
    const kind = practiceKind(row.mode);
    if (kind === 'physical') {
      bucket.physicalAttempts += 1;
      if (!bucket.physicalLatest) bucket.physicalLatest = latestPractice(row);
    } else {
      bucket.digitalAttempts += 1;
      if (!bucket.digitalLatest) bucket.digitalLatest = latestPractice(row);
    }
  }

  const users = roster.map((person) => {
    const id = String(person._id);
    const activity = activityByUser.get(id) || blankActivity();
    const practice = practiceByUser.get(id) || {
      digitalAttempts: 0,
      physicalAttempts: 0,
      digitalLatest: null,
      physicalLatest: null,
    };
    const tutorialWatchSeconds = tutorialByUser.get(id) || 0;
    const activeSeconds = activity.digitalSeconds + activity.physicalSeconds + activity.otherSeconds + tutorialWatchSeconds;
    return {
      userId: id,
      role: person.role,
      name: person.fullName || person.username || person.email || 'User',
      username: person.username || '',
      email: person.email || '',
      digitalSeconds: activity.digitalSeconds,
      physicalSeconds: activity.physicalSeconds,
      otherAbacusSeconds: activity.otherSeconds,
      digitalActiveTime: formatDuration(activity.digitalSeconds),
      physicalActiveTime: formatDuration(activity.physicalSeconds),
      tutorialWatchSeconds,
      tutorialWatchTime: formatDuration(tutorialWatchSeconds),
      otherAbacusTime: formatDuration(activity.otherSeconds),
      digitalSessionCount: activity.digitalSessionCount,
      physicalSessionCount: activity.physicalSessionCount,
      apkSeconds: activity.mobileSeconds,
      exeSeconds: activity.desktopSeconds,
      webSeconds: activity.webSeconds,
      apkTime: formatDuration(activity.mobileSeconds),
      exeTime: formatDuration(activity.desktopSeconds),
      lastActiveAt: activity.lastActiveAt,
      digitalAttempts: practice.digitalAttempts,
      physicalAttempts: practice.physicalAttempts,
      digitalLatest: practice.digitalLatest,
      physicalLatest: practice.physicalLatest,
      activeSeconds,
    };
  });

  users.sort((a, b) => b.activeSeconds - a.activeSeconds || a.name.localeCompare(b.name));

  const totals = users.reduce(
    (sum, row) => {
      sum.digitalSeconds += row.digitalSeconds;
      sum.physicalSeconds += row.physicalSeconds;
      sum.tutorialWatchSeconds += row.tutorialWatchSeconds;
      sum.digitalAttempts += row.digitalAttempts;
      sum.physicalAttempts += row.physicalAttempts;
      if (row.activeSeconds > 0 || row.digitalAttempts > 0 || row.physicalAttempts > 0) sum.activeUsers += 1;
      return sum;
    },
    { digitalSeconds: 0, physicalSeconds: 0, tutorialWatchSeconds: 0, digitalAttempts: 0, physicalAttempts: 0, activeUsers: 0 },
  );

  return {
    schoolId: String(school._id),
    schoolName: school.name || '',
    schoolCode: school.schoolCode || '',
    from: range.from,
    to: range.to,
    timezone: range.timezone,
    userCount: users.length,
    activeUsers: totals.activeUsers,
    digitalActiveTime: formatDuration(totals.digitalSeconds),
    physicalActiveTime: formatDuration(totals.physicalSeconds),
    tutorialWatchTime: formatDuration(totals.tutorialWatchSeconds),
    digitalAttempts: totals.digitalAttempts,
    physicalAttempts: totals.physicalAttempts,
    users: users.map(({ activeSeconds, ...row }) => row),
  };
}
