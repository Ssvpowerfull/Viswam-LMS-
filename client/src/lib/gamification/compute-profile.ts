import type { BadgeId } from "./constants";
import type { ServerGamificationProfile } from "./api";

/**
 * XP, coins, level and badges come only from the gamification API; the client never estimates them
 * (HUI-045/046/047). null = the server profile is unavailable, shown as "—".
 */
export type StudentGamificationProfile = {
  xp: number | null;
  coins: number | null;
  level: number | null;
  levelProgress: number | null;
  streak: number;
  longestStreak: number;
  rank: number | null;
  classRank: number | null;
  dailyGoalPercent: number;
  dailyGoalCompleted: number;
  dailyGoalTotal: number;
  unlockedBadges: BadgeId[];
  weeklyStudyMinutes: number;
};

export function computeGamificationProfile(input: {
  server: ServerGamificationProfile | null;
  streak?: number;
  rank?: number | null;
  completedTodos?: number;
  totalTodos?: number;
  weeklyStudyMinutes?: number;
}): StudentGamificationProfile {
  const { server } = input;
  const streak = server?.streak ?? input.streak ?? 0;
  const dailyGoalTotal = Math.max(input.totalTodos ?? 5, 1);
  const dailyGoalCompleted = input.completedTodos ?? 0;

  return {
    xp: server?.xp ?? null,
    coins: server?.coins ?? null,
    level: server?.level ?? null,
    levelProgress: server?.levelProgress ?? null,
    streak,
    longestStreak: server?.longestStreak ?? streak,
    rank: input.rank ?? null,
    classRank: input.rank ?? null,
    dailyGoalPercent: Math.round((dailyGoalCompleted / dailyGoalTotal) * 100),
    dailyGoalCompleted,
    dailyGoalTotal,
    unlockedBadges: server?.badges ?? [],
    weeklyStudyMinutes: input.weeklyStudyMinutes ?? 0,
  };
}
