import User from '../models/User.js';
import { GAMIFICATION_BADGE_IDS } from '../constants/gamificationConstants.js';

const XP_PER_LEVEL = 500;
const QUIZ_PASS_XP = 50;
const VIDEO_COMPLETE_XP = 20;
const STREAK_XP_PER_DAY = 25;
const PASSING_SCORE_PERCENT = 60;

export function computeLevel(xp) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const levelProgress = Math.round(((xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100);
  return { level, levelProgress };
}

function defaultGamification() {
  return {
    xp: 0,
    coins: 0,
    badges: [],
    quizzesPassed: 0,
    videosCompleted: 0,
  };
}

export function ensureGamification(user) {
  if (!user.gamification || typeof user.gamification !== 'object') {
    user.gamification = defaultGamification();
  }
  return user.gamification;
}

export async function awardXp(userId, amount, meta = {}) {
  if (!amount || amount <= 0) return null;
  const user = await User.findById(userId);
  if (!user) return null;
  const g = ensureGamification(user);
  g.xp = (g.xp || 0) + amount;
  g.coins = Math.floor(g.xp / 8);
  if (meta.quizPassed) g.quizzesPassed = (g.quizzesPassed || 0) + 1;
  if (meta.videoCompleted) g.videosCompleted = (g.videosCompleted || 0) + 1;
  syncBadges(user);
  await user.save();
  return buildGamificationResponse(user);
}

function syncBadges(user) {
  const g = ensureGamification(user);
  const streak = user.studyStreak?.current || 0;
  const overall = user.overallProgress || 0;
  const badges = new Set(g.badges || []);

  if (streak >= 7) badges.add('streak_7');
  if (overall >= 75) badges.add('top_performer');
  if ((g.quizzesPassed || 0) >= 3 && overall >= 50) badges.add('quiz_master');
  if ((g.xp || 0) >= 1000) badges.add('elite_learner');
  if ((g.quizzesPassed || 0) >= 5) badges.add('study_champion');
  if ((g.videosCompleted || 0) >= 10) badges.add('fast_learner');
  if ((g.videosCompleted || 0) >= 5) badges.add('video_master');

  g.badges = [...badges].filter((id) => GAMIFICATION_BADGE_IDS.includes(id));
}

export function buildGamificationResponse(user) {
  const g = ensureGamification(user);
  const { level, levelProgress } = computeLevel(g.xp || 0);
  const streak = user.studyStreak?.current || 0;
  return {
    xp: g.xp || 0,
    coins: g.coins ?? Math.floor((g.xp || 0) / 8),
    level,
    levelProgress,
    streak,
    longestStreak: user.studyStreak?.longest || streak,
    badges: g.badges || [],
    quizzesPassed: g.quizzesPassed || 0,
    videosCompleted: g.videosCompleted || 0,
    overallProgress: user.overallProgress || 0,
  };
}

export async function getGamificationProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) return null;
  return buildGamificationResponse(user);
}

export async function handleQuizSubmitGamification(userId, score, totalPoints) {
  const pct = totalPoints > 0 ? Math.round((score / totalPoints) * 100) : 0;
  if (pct < PASSING_SCORE_PERCENT) {
    return { passed: false, xpAwarded: 0, profile: await getGamificationProfile(userId) };
  }
  const profile = await awardXp(userId, QUIZ_PASS_XP, { quizPassed: true });
  return { passed: true, xpAwarded: QUIZ_PASS_XP, profile };
}

export { QUIZ_PASS_XP, VIDEO_COMPLETE_XP, STREAK_XP_PER_DAY, PASSING_SCORE_PERCENT };
