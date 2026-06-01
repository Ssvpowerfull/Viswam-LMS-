import mongoose from 'mongoose';
import OttWatchProgress from '../models/OttWatchProgress.js';
import OttWatchlistItem from '../models/OttWatchlistItem.js';
import User from '../models/User.js';
import { awardXp, VIDEO_COMPLETE_XP } from './gamificationService.js';

const COMPLETE_THRESHOLD = 92;

export async function getProgressMap(userId) {
  const rows = await OttWatchProgress.find({ userId }).lean();
  const map = {};
  for (const r of rows) {
    map[String(r.contentId)] = {
      videoId: String(r.contentId),
      positionSeconds: r.positionSeconds || 0,
      durationSeconds: r.durationSeconds || 0,
      updatedAt: r.lastWatchedAt?.toISOString?.() || r.updatedAt,
      completed: !!r.completed,
      progressPercent: r.progressPercent || 0,
      watchTimeSeconds: r.watchTimeSeconds || 0,
    };
  }
  return map;
}

export async function upsertWatchProgress(userId, payload) {
  const {
    contentId,
    positionSeconds = 0,
    durationSeconds = 0,
    watchTimeDelta = 0,
    title = '',
    subjectId,
  } = payload;

  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw new Error('Invalid contentId');
  }

  const dur = Math.max(0, Number(durationSeconds) || 0);
  const pos = Math.max(0, Number(positionSeconds) || 0);
  const progressPercent = dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : 0;
  const completed = progressPercent >= COMPLETE_THRESHOLD;

  const existing = await OttWatchProgress.findOne({ userId, contentId }).lean();
  const watchTimeSeconds =
    (existing?.watchTimeSeconds || 0) + Math.max(0, Number(watchTimeDelta) || 0);

  const row = await OttWatchProgress.findOneAndUpdate(
    { userId, contentId },
    {
      $set: {
        positionSeconds: pos,
        durationSeconds: dur,
        progressPercent,
        completed,
        lastWatchedAt: new Date(),
        watchTimeSeconds,
        title: title || existing?.title || '',
        subjectId: subjectId || existing?.subjectId,
      },
    },
    { upsert: true, new: true, runValidators: true },
  ).lean();

  let xpAwarded = 0;
  if (completed && !existing?.xpAwardedForComplete) {
    await OttWatchProgress.updateOne(
      { _id: row._id },
      { $set: { xpAwardedForComplete: true } },
    );
    await awardXp(userId, VIDEO_COMPLETE_XP, { videoCompleted: true });
    xpAwarded = VIDEO_COMPLETE_XP;
  }

  return {
    progress: {
      videoId: String(row.contentId),
      positionSeconds: row.positionSeconds,
      durationSeconds: row.durationSeconds,
      updatedAt: row.lastWatchedAt,
      completed: row.completed,
      progressPercent: row.progressPercent,
    },
    xpAwarded,
  };
}

export async function getContinueWatching(userId, limit = 12) {
  const rows = await OttWatchProgress.find({
    userId,
    completed: false,
    positionSeconds: { $gt: 5 },
  })
    .sort({ lastWatchedAt: -1 })
    .limit(limit)
    .lean();
  return rows.map((r) => String(r.contentId));
}

export async function getWatchlistIds(userId) {
  const rows = await OttWatchlistItem.find({ userId }).sort({ createdAt: -1 }).lean();
  return rows.map((r) => String(r.contentId));
}

export async function toggleWatchlist(userId, contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw new Error('Invalid contentId');
  }
  const existing = await OttWatchlistItem.findOne({ userId, contentId });
  if (existing) {
    await OttWatchlistItem.deleteOne({ _id: existing._id });
    return { inList: false };
  }
  await OttWatchlistItem.create({ userId, contentId });
  return { inList: true };
}

export async function getStudentOttAnalytics(userId) {
  const rows = await OttWatchProgress.find({ userId }).lean();
  const totalWatchSeconds = rows.reduce((s, r) => s + (r.watchTimeSeconds || 0), 0);
  const completedCount = rows.filter((r) => r.completed).length;
  const inProgress = rows.filter((r) => !r.completed && r.positionSeconds > 0).length;
  const user = await User.findById(userId).select('gamification studyStreak fullName').lean();

  return {
    totalWatchMinutes: Math.round(totalWatchSeconds / 60),
    videosStarted: rows.length,
    videosCompleted: completedCount,
    inProgress,
    completionRate:
      rows.length > 0 ? Math.round((completedCount / rows.length) * 100) : 0,
    gamification: user?.gamification,
    streak: user?.studyStreak?.current || 0,
  };
}

/** School-scoped analytics for admin */
export async function getSchoolOttAnalytics(schoolId) {
  const students = await User.find({ schoolId, role: 'student', isActive: { $ne: false } })
    .select('_id fullName')
    .lean();
  const studentIds = students.map((s) => s._id);
  if (!studentIds.length) {
    return {
      activeStudents: 0,
      totalStudents: 0,
      totalWatchMinutes: 0,
      videosCompleted: 0,
      engagementRate: 0,
      topLearners: [],
    };
  }

  const rows = await OttWatchProgress.find({ userId: { $in: studentIds } }).lean();
  const byUser = new Map();
  for (const r of rows) {
    const uid = String(r.userId);
    if (!byUser.has(uid)) {
      byUser.set(uid, { watchSeconds: 0, completed: 0 });
    }
    const u = byUser.get(uid);
    u.watchSeconds += r.watchTimeSeconds || 0;
    if (r.completed) u.completed += 1;
  }

  const topLearners = students
    .map((s) => {
      const stats = byUser.get(String(s._id)) || { watchSeconds: 0, completed: 0 };
      return {
        studentId: String(s._id),
        name: s.fullName,
        watchMinutes: Math.round(stats.watchSeconds / 60),
        videosCompleted: stats.completed,
      };
    })
    .sort((a, b) => b.watchMinutes - a.watchMinutes)
    .slice(0, 10);

  return {
    activeStudents: byUser.size,
    totalStudents: students.length,
    totalWatchMinutes: Math.round(rows.reduce((s, r) => s + (r.watchTimeSeconds || 0), 0) / 60),
    videosCompleted: rows.filter((r) => r.completed).length,
    engagementRate:
      students.length > 0 ? Math.round((byUser.size / students.length) * 100) : 0,
    topLearners,
  };
}

export async function getPlatformOttAnalytics() {
  const [totalProgress, completed, students] = await Promise.all([
    OttWatchProgress.countDocuments(),
    OttWatchProgress.countDocuments({ completed: true }),
    User.countDocuments({ role: 'student', isActive: { $ne: false } }),
  ]);
  const agg = await OttWatchProgress.aggregate([
    { $group: { _id: null, watch: { $sum: '$watchTimeSeconds' } } },
  ]);
  const totalWatchSeconds = agg[0]?.watch || 0;
  const recent = await OttWatchProgress.find()
    .sort({ lastWatchedAt: -1 })
    .limit(10)
    .populate('userId', 'fullName')
    .lean();

  return {
    totalStudents: students,
    totalWatchSessions: totalProgress,
    videosCompleted: completed,
    totalWatchHours: Math.round(totalWatchSeconds / 3600),
    completionRate: totalProgress > 0 ? Math.round((completed / totalProgress) * 100) : 0,
    recentActivity: recent.map((r) => ({
      studentName: r.userId?.fullName || 'Student',
      title: r.title,
      progressPercent: r.progressPercent,
      lastWatchedAt: r.lastWatchedAt,
    })),
  };
}
