export type BadgeId =
  | 'top_performer'
  | 'streak_7'
  | 'fast_learner'
  | 'study_champion'
  | 'quiz_master'
  | 'elite_learner'
  | 'video_master';

export type StudentGamificationProfile = {
  xp: number;
  coins: number;
  level: number;
  levelProgress: number;
  streak: number;
  longestStreak: number;
  rank: number | null;
  dailyGoalPercent: number;
  dailyGoalCompleted: number;
  dailyGoalTotal: number;
  unlockedBadges: BadgeId[];
};

export type ServerGamificationProfile = {
  xp: number;
  coins: number;
  level: number;
  levelProgress: number;
  streak: number;
  longestStreak: number;
  badges: BadgeId[];
  quizzesPassed: number;
  videosCompleted: number;
  overallProgress: number;
};

const XP_PER_LEVEL = 500;

export function computeLevel(xp: number) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1;
  const levelProgress = Math.round(((xp % XP_PER_LEVEL) / XP_PER_LEVEL) * 100);
  return { level, levelProgress };
}

export function computeGamificationProfile(input: {
  overallProgress?: number;
  streak?: number;
  longestStreak?: number;
  rank?: number | null;
  examResultCount?: number;
  quizCount?: number;
  completedTodos?: number;
  totalTodos?: number;
  weeklyStudyMinutes?: number;
  subjectAvgProgress?: number;
}): StudentGamificationProfile {
  const overall = input.overallProgress ?? 0;
  const streak = input.streak ?? 0;
  const exams = input.examResultCount ?? 0;
  const quizzes = input.quizCount ?? 0;
  const weeklyMin = input.weeklyStudyMinutes ?? 0;

  const xp =
    Math.round(overall * 12) +
    streak * 25 +
    exams * 40 +
    quizzes * 15 +
    Math.min(weeklyMin, 600);

  const coins = Math.floor(xp / 8);
  const { level, levelProgress } = computeLevel(xp);

  const dailyGoalTotal = Math.max(input.totalTodos ?? 5, 1);
  const dailyGoalCompleted = input.completedTodos ?? 0;
  const dailyGoalPercent = Math.round((dailyGoalCompleted / dailyGoalTotal) * 100);

  const unlocked: BadgeId[] = [];
  if (streak >= 7) unlocked.push('streak_7');
  if (overall >= 75 || (input.subjectAvgProgress ?? 0) >= 80) unlocked.push('top_performer');
  if (dailyGoalPercent >= 80 && dailyGoalCompleted >= 3) unlocked.push('fast_learner');
  if (weeklyMin >= 600) unlocked.push('study_champion');
  if (quizzes >= 3 && overall >= 50) unlocked.push('quiz_master');
  if (xp >= 1000) unlocked.push('elite_learner');

  return {
    xp,
    coins,
    level,
    levelProgress,
    streak,
    longestStreak: input.longestStreak ?? streak,
    rank: input.rank ?? null,
    dailyGoalPercent,
    dailyGoalCompleted,
    dailyGoalTotal,
    unlockedBadges: unlocked,
  };
}

export function mergeGamificationProfile(
  computed: StudentGamificationProfile,
  server: ServerGamificationProfile | null,
): StudentGamificationProfile {
  if (!server) return computed;
  return {
    ...computed,
    xp: Math.max(computed.xp, server.xp),
    coins: Math.max(computed.coins, server.coins),
    level: server.level,
    levelProgress: server.levelProgress,
    streak: server.streak,
    longestStreak: server.longestStreak,
    unlockedBadges: [...new Set([...computed.unlockedBadges, ...(server.badges || [])])],
  };
}

const SUBJECT_GRADIENTS: Record<string, [string, string]> = {
  mathematics: ['#0B1F3A', '#1e4a7a'],
  math: ['#0B1F3A', '#1e4a7a'],
  science: ['#065f46', '#00A86B'],
  english: ['#4c1d95', '#7c3aed'],
  abacus: ['#92400e', '#D4AF37'],
};

export function subjectGradient(name: string): [string, string] {
  const key = String(name || '')
    .toLowerCase()
    .replace(/\s+/g, '_');
  for (const [k, v] of Object.entries(SUBJECT_GRADIENTS)) {
    if (key.includes(k)) return v;
  }
  return ['#0B1F3A', '#153456'];
}
