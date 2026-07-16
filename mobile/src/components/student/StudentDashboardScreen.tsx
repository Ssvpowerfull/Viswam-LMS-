import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  InteractionManager,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import { QuickPressable } from '@/src/components/ui/QuickPressable';
import { useMobilePending } from '@/src/components/ui/MobilePendingOverlay';
import { StudentTvHomeScreen } from '@/src/components/student/StudentTvHomeScreen';
import { LmsHomeHeader } from '@/src/components/dashboard/StreamingDashboardShell';
import { StudentDashboardOttSection } from '@/src/components/student/StudentDashboardOttSection';
import { useAuth } from '@/src/lib/auth';
import {
  computeGamificationProfile,
  mergeGamificationProfile,
  subjectGradient,
  type StudentGamificationProfile,
} from '@/src/lib/gamification';
import {
  fetchDashboardBootstrap,
  fetchGamificationProfile,
  getCachedDashboardBootstrap,
  getStudentFirstName,
  pingStudyStreak,
  type DashboardBootstrap,
  type DashboardSubject,
} from '@/src/lib/student';
import { fetchOttCatalog, type OttVideo } from '@/src/lib/ott';
import { buildDashboardProgramTiles } from '@/src/lib/product-catalog';
import { sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { withLmsAbacusProductAssignments } from '@/src/lib/school-abacus';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import { assignedProductsFromScope, buildStudentProductScope } from '@/src/lib/paths-browse-scope';
import { MY_CLASSES_LABEL, openPathsBrowse } from '@/src/lib/paths-navigation';
import { colors, radius, spacing } from '@/src/theme';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

function StatChip({
  label,
  value,
  hint,
  icon,
  iconColor,
  progress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  progress?: number;
}) {
  return (
    <View style={styles.statChip}>
      <View style={styles.statChipHeader}>
        <Ionicons name={icon} size={16} color={iconColor} />
        <Text style={styles.statChipLabel}>{label}</Text>
      </View>
      <Text style={styles.statChipValue}>{value}</Text>
      {hint ? <Text style={styles.statChipHint}>{hint}</Text> : null}
      {progress != null ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${Math.min(progress, 100)}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

function SubjectCard({
  subject,
  progress,
  onPress,
}: {
  subject: DashboardSubject;
  progress: number;
  onPress: () => void;
}) {
  const gradient = subjectGradient(subject.name);
  const contentCount = subject.contentCount ?? 0;

  return (
    <QuickPressable style={styles.subjectCard} onPress={onPress}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.subjectGradient}>
        <View style={styles.subjectTop}>
          <View style={styles.subjectIconWrap}>
            <Ionicons name="book-outline" size={20} color="#fff" />
          </View>
          <View style={styles.subjectProgressRing}>
            <Text style={styles.subjectProgressText}>{progress}%</Text>
          </View>
        </View>
        <Text style={styles.subjectName} numberOfLines={2}>
          {subject.name}
        </Text>
        <Text style={styles.subjectMeta}>
          {contentCount > 0 ? `${contentCount} item${contentCount !== 1 ? 's' : ''}` : 'Start learning'}
        </Text>
        <View style={styles.subjectCta}>
          <Text style={styles.subjectCtaText}>Open lessons</Text>
          <Ionicons name="arrow-forward" size={14} color="rgba(255,255,255,0.9)" />
        </View>
      </LinearGradient>
    </QuickPressable>
  );
}

function HeroSection({
  stream,
  profile,
  onContinue,
  onQuizzes,
  onExams,
}: {
  stream?: string;
  profile: StudentGamificationProfile;
  onContinue: () => void;
  onQuizzes: () => void;
  onExams: () => void;
}) {
  return (
    <LinearGradient
      colors={['#0B1F3A', '#153456', '#1e4a7a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <Text style={styles.heroSub}>
        {stream ? `${stream} journey` : 'Personalized journey'} — complete lessons, earn XP, and climb
        the leaderboard.
      </Text>

      <View style={styles.heroActions}>
        <QuickPressable style={styles.heroPrimaryBtn} onPress={onContinue}>
          <Ionicons name="play" size={16} color={colors.navy} />
          <Text style={styles.heroPrimaryText}>Continue learning</Text>
        </QuickPressable>
        <QuickPressable style={styles.heroSecondaryBtn} onPress={onExams}>
          <Ionicons name="document-text-outline" size={16} color="#fff" />
          <Text style={styles.heroSecondaryText}>Online exams</Text>
        </QuickPressable>
        <QuickPressable style={styles.heroSecondaryBtn} onPress={onQuizzes}>
          <Ionicons name="trophy-outline" size={16} color="#fff" />
          <Text style={styles.heroSecondaryText}>My quizzes</Text>
        </QuickPressable>
      </View>

      <View style={styles.goalCard}>
        <View style={styles.goalHeader}>
          <Ionicons name="flag-outline" size={16} color={colors.gold} />
          <Text style={styles.goalTitle}>Today's goal</Text>
        </View>
        <Text style={styles.goalPercent}>{profile.dailyGoalPercent}%</Text>
        <Text style={styles.goalMeta}>
          {profile.dailyGoalCompleted} of {profile.dailyGoalTotal} tasks complete
        </Text>
        <View style={styles.goalTrack}>
          <View style={[styles.goalFill, { width: `${Math.min(profile.dailyGoalPercent, 100)}%` }]} />
        </View>
      </View>
    </LinearGradient>
  );
}

function profileFromBootstrap(data: DashboardBootstrap): StudentGamificationProfile {
  const streak = data.studyStreak?.count ?? data.user?.studyStreak?.current ?? 0;
  const longest = data.user?.studyStreak?.longest ?? streak;
  return computeGamificationProfile({
    overallProgress: data.user?.overallProgress ?? 0,
    streak,
    longestStreak: longest,
    examResultCount: data.stats?.examResultCount ?? 0,
    quizCount: data.stats?.quizCount ?? 0,
    completedTodos: Math.min(data.stats?.quizCount ?? 0, 5),
    totalTodos: 5,
  });
}

export function StudentDashboardScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { runPending } = useMobilePending();
  const { isTv } = useDeviceFormFactor();
  const cachedBootstrap = getCachedDashboardBootstrap();
  const [loading, setLoading] = useState(!cachedBootstrap);
  const [refreshing, setRefreshing] = useState(false);
  const [bootstrap, setBootstrap] = useState<DashboardBootstrap | null>(() => cachedBootstrap ?? null);
  const [profile, setProfile] = useState<StudentGamificationProfile | null>(() =>
    cachedBootstrap ? profileFromBootstrap(cachedBootstrap) : null,
  );
  const [ottVideos, setOttVideos] = useState<OttVideo[]>([]);
  const [ottLoading, setOttLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!getCachedDashboardBootstrap()) setLoading(true);
    setError(null);

    const applyDashboardData = (
      data: DashboardBootstrap,
      serverProfile: Awaited<ReturnType<typeof fetchGamificationProfile>> | null,
      streakPing: Awaited<ReturnType<typeof pingStudyStreak>> | null,
      ottCatalog: Awaited<ReturnType<typeof fetchOttCatalog>> | null,
    ) => {
      const streak =
        streakPing?.current ??
        data.studyStreak?.count ??
        data.user?.studyStreak?.current ??
        0;
      const longest =
        streakPing?.longest ??
        data.user?.studyStreak?.longest ??
        streak;

      const computed = computeGamificationProfile({
        overallProgress: data.user?.overallProgress ?? 0,
        streak,
        longestStreak: longest,
        examResultCount: data.stats?.examResultCount ?? 0,
        quizCount: serverProfile?.quizzesPassed ?? data.stats?.quizCount ?? 0,
        completedTodos: Math.min(data.stats?.quizCount ?? 0, 5),
        totalTodos: 5,
      });

      setBootstrap(data);
      setProfile(mergeGamificationProfile(computed, serverProfile));
      if (ottCatalog) setOttVideos(ottCatalog.videos);
    };

    try {
      if (isRefresh) {
        const [data, serverProfile, streakPing, ottCatalog] = await Promise.all([
          fetchDashboardBootstrap({ refresh: true }),
          fetchGamificationProfile(),
          pingStudyStreak(),
          fetchOttCatalog(),
        ]);
        if (!data) {
          setError('Could not load your dashboard. Pull to refresh.');
          if (!getCachedDashboardBootstrap()) {
            setBootstrap(null);
            setProfile(null);
          }
          return;
        }
        applyDashboardData(data, serverProfile, streakPing, ottCatalog);
        return;
      }

      const data = await fetchDashboardBootstrap();
      if (!data) {
        setError('Could not load your dashboard. Pull to refresh.');
        if (!getCachedDashboardBootstrap()) {
          setBootstrap(null);
          setProfile(null);
        }
        return;
      }

      applyDashboardData(data, null, null, null);
      setLoading(false);

      InteractionManager.runAfterInteractions(() => {
        void (async () => {
          try {
            const [serverProfile, streakPing, ottCatalog] = await Promise.all([
              fetchGamificationProfile(),
              pingStudyStreak(),
              fetchOttCatalog(),
            ]);
            applyDashboardData(data, serverProfile, streakPing, ottCatalog);
          } catch {
            /* best-effort secondary data */
          } finally {
            setOttLoading(false);
          }
        })();
      });
    } catch {
      setError('Something went wrong. Pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      if (isRefresh) setOttLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const { hydrateStudentDashboardFromDisk } = await import('@/src/lib/student');
      const disk = await hydrateStudentDashboardFromDisk();
      if (disk) {
        setBootstrap((prev) => prev ?? disk);
        setProfile((prev) => prev ?? profileFromBootstrap(disk));
        setLoading(false);
      }
    })();
    void load();
  }, [load]);

  const displayName = getStudentFirstName(bootstrap?.user?.fullName || user?.fullName);
  const studentCaption = bootstrap?.user?.educationStream
    ? `${bootstrap.user.educationStream} — learn, practice & earn rewards`
    : 'Student — learn, practice & earn rewards';
  const subjects = bootstrap?.subjects ?? [];
  const overallProgress = bootstrap?.user?.overallProgress ?? 0;

  const handleLogout = useCallback(() => {
    runPending(async () => {
      router.replace('/login');
      await signOut();
    });
  }, [router, runPending, signOut]);

  const openPrograms = useCallback(
    () => runPending(async () => openPathsBrowse(router, 'student')),
    [router, runPending],
  );

  const openExams = useCallback(
    () => runPending(async () => router.push('/student/exams' as '/student/exams')),
    [router, runPending],
  );

  const openSubject = useCallback(
    (subjectId: string) =>
      runPending(async () => {
        if (subjectId) {
          router.push(`/student/subject/${subjectId}` as '/student/subject/1');
          return;
        }
        openPathsBrowse(router, 'student');
      }),
    [router, runPending],
  );

  const openProgram = useCallback(
    (productCode: string) =>
      runPending(async () => navigateToLicensedProgram(router, 'student', productCode || 'ABACUS')),
    [router, runPending],
  );

  const subjectCards = useMemo(
    () =>
      subjects.slice(0, 6).map((s) => ({
        subject: s,
        progress: typeof overallProgress === 'number' ? Math.round(overallProgress) : 0,
      })),
    [subjects, overallProgress],
  );

  const includeAbacus = hasAbacusAccess(user);

  const myPrograms = useMemo(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    const assigned = sortLicensedProductsByCatalogOrder(
      withLmsAbacusProductAssignments(fromScope, includeAbacus),
    );

    if (!assigned.length) return [];

    const { myPrograms: tiles } = buildDashboardProgramTiles(assigned, { includeAbacus });
    return tiles;
  }, [bootstrap, includeAbacus]);

  if (loading && !bootstrap) {
    return <LoadingView label="Loading dashboard…" icon="school-outline" />;
  }

  if (error && !bootstrap) {
    return (
      <SafeAreaView style={styles.errorRoot} edges={['top']}>
        <Ionicons name="cloud-offline-outline" size={40} color={colors.textMuted} />
        <Text style={styles.errorText}>{error}</Text>
        <QuickPressable style={styles.retryBtn} onPress={() => void load()}>
          <Text style={styles.retryText}>Try again</Text>
        </QuickPressable>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return <LoadingView label="Loading dashboard…" />;
  }

  if (isTv && bootstrap) {
    return (
      <StudentTvHomeScreen
        welcomeName={displayName}
        roleCaption={studentCaption}
        bootstrap={bootstrap}
        subjects={subjects}
        ottVideos={ottVideos}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.navy} />
        }
      >
        <LmsHomeHeader
          welcomeName={displayName}
          roleCaption={studentCaption}
          onLogout={handleLogout}
        />

        <HeroSection
          stream={bootstrap?.user?.educationStream}
          profile={profile}
          onContinue={openPrograms}
          onQuizzes={openPrograms}
          onExams={openExams}
        />

        <View style={styles.statsGrid}>
          <StatChip
            label="XP"
            value={profile.xp.toLocaleString()}
            hint={`Level ${profile.level}`}
            icon="flash-outline"
            iconColor={colors.emerald}
            progress={profile.levelProgress}
          />
          <StatChip
            label="Coins"
            value={profile.coins}
            hint="Redeem rewards soon"
            icon="logo-bitcoin"
            iconColor="#b45309"
          />
          <StatChip
            label="Streak"
            value={`${profile.streak} days`}
            hint={`Best: ${profile.longestStreak} days`}
            icon="flame-outline"
            iconColor="#ea580c"
          />
          <StatChip
            label="Rank"
            value={profile.rank != null ? `#${profile.rank}` : '—'}
            hint="Class leaderboard"
            icon="trophy-outline"
            iconColor={colors.navy}
          />
        </View>

        {myPrograms.length > 0 ? (
          <View style={styles.programsSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{MY_CLASSES_LABEL}</Text>
              <Text style={styles.sectionSub}>Licensed programs for your school</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.programsRow}
            >
              {myPrograms.map((tile) => (
                <QuickPressable
                  key={tile.productCode || tile.key}
                  style={styles.programCard}
                  onPress={() => openProgram(tile.productCode || 'ABACUS')}
                >
                  <LinearGradient
                    colors={tile.gradient}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.programPoster}
                  >
                    {tile.image ? (
                      <Image source={tile.image} style={styles.programImage} resizeMode="contain" />
                    ) : (
                      <Ionicons name={tile.icon} size={28} color="rgba(255,255,255,0.9)" />
                    )}
                  </LinearGradient>
                  <Text style={styles.programTitle} numberOfLines={2}>
                    {tile.name}
                  </Text>
                  <Text style={styles.programSub} numberOfLines={2}>
                    {tile.subtitle}
                  </Text>
                </QuickPressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Your subjects</Text>
          <Text style={styles.sectionSub}>Each subject is your personal learning app</Text>
        </View>

        {subjectCards.length > 0 ? (
          <View style={styles.subjectGrid}>
            {subjectCards.map(({ subject, progress }) => (
              <SubjectCard
                key={subject.id || subject._id || subject.name}
                subject={subject}
                progress={progress}
                onPress={() => openSubject(String(subject.id || subject._id || '').trim())}
              />
            ))}
          </View>
        ) : (
          <View style={styles.emptySubjects}>
            <Ionicons name="library-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptySubjectsText}>No subjects assigned yet</Text>
          </View>
        )}

        <StudentDashboardOttSection videos={ottVideos} loading={ottLoading} />

        {bootstrap?.stats ? (
          <View style={styles.quickStats}>
            <View style={styles.quickStatItem}>
              <Text style={styles.quickStatValue}>{bootstrap.stats.subjectCount ?? 0}</Text>
              <Text style={styles.quickStatLabel}>Subjects</Text>
            </View>
            <View style={styles.quickStatDivider} />
            <View style={styles.quickStatItem}>
              <Text style={styles.quickStatValue}>{bootstrap.stats.totalContent ?? 0}</Text>
              <Text style={styles.quickStatLabel}>Resources</Text>
            </View>
            <View style={styles.quickStatDivider} />
            <View style={styles.quickStatItem}>
              <Text style={styles.quickStatValue}>{bootstrap.stats.quizCount ?? 0}</Text>
              <Text style={styles.quickStatLabel}>Quizzes</Text>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { paddingBottom: spacing.xl },
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorText: { color: colors.textMuted, textAlign: 'center', lineHeight: 22 },
  retryBtn: {
    backgroundColor: colors.navy,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  retryText: { color: '#fff', fontWeight: '700' },

  hero: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.xl,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  heroSub: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  heroPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  heroPrimaryText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  heroSecondaryText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  goalCard: {
    marginTop: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: spacing.md,
  },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  goalTitle: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600' },
  goalPercent: { marginTop: 6, fontSize: 28, fontWeight: '800', color: '#fff' },
  goalMeta: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  goalTrack: {
    marginTop: spacing.sm,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  goalFill: { height: '100%', borderRadius: 3, backgroundColor: colors.gold },

  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  statChip: {
    width: '48%',
    flexGrow: 1,
    minWidth: '46%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statChipHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statChipLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: colors.textMuted,
  },
  statChipValue: {
    marginTop: 6,
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
  },
  statChipHint: { marginTop: 2, fontSize: 12, color: colors.textMuted },
  progressTrack: {
    marginTop: spacing.sm,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceLight,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: colors.emerald },

  sectionHeader: {
    paddingHorizontal: spacing.md,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: colors.navy },
  sectionSub: { marginTop: 4, fontSize: 13, color: colors.textMuted },

  subjectGrid: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  subjectCard: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  subjectGradient: { padding: spacing.md, minHeight: 140 },
  subjectTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  subjectIconWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  subjectProgressRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  subjectProgressText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  subjectName: {
    marginTop: spacing.sm,
    fontSize: 18,
    fontWeight: '800',
    color: '#fff',
    textTransform: 'capitalize',
  },
  subjectMeta: { marginTop: 4, fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  subjectCta: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  subjectCtaText: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', fontSize: 13 },

  emptySubjects: {
    marginHorizontal: spacing.md,
    padding: spacing.xl,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  emptySubjectsText: { color: colors.textMuted, fontSize: 14 },

  quickStats: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
  },
  quickStatItem: { flex: 1, alignItems: 'center' },
  quickStatValue: { fontSize: 22, fontWeight: '800', color: colors.navy },
  quickStatLabel: { marginTop: 2, fontSize: 12, color: colors.textMuted },
  quickStatDivider: { width: 1, backgroundColor: colors.border },

  programsSection: { marginTop: spacing.lg },
  programsRow: { paddingHorizontal: spacing.md, gap: 12, paddingBottom: 4 },
  programCard: { width: 132 },
  programPoster: {
    height: 168,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  programImage: { width: '100%', height: '100%' },
  programTitle: { marginTop: 8, fontSize: 13, fontWeight: '700', color: colors.navy },
  programSub: { marginTop: 2, fontSize: 11, color: colors.textMuted },
});
