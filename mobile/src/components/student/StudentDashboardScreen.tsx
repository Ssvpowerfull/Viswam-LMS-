import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import {
  buildDashboardProgramTiles,
  CENTURY_SKILLS_LABEL,
  CENTURY_SKILLS_SUBTITLE,
} from '@/src/lib/product-catalog';
import { sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { withLmsAbacusProductAssignments } from '@/src/lib/school-abacus';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import { assignedProductsFromScope, buildStudentProductScope } from '@/src/lib/paths-browse-scope';
import { MY_CLASSES_LABEL, openPathsBrowse } from '@/src/lib/paths-navigation';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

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
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.statChip, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.statChipHeader}>
        <Ionicons name={icon} size={16} color={iconColor} />
        <Text style={[styles.statChipLabel, { color: c.textMuted }]}>{label}</Text>
      </View>
      <Text style={[styles.statChipValue, { color: c.text }]}>{value}</Text>
      {hint ? <Text style={[styles.statChipHint, { color: c.textMuted }]}>{hint}</Text> : null}
      {progress != null ? (
        <View style={[styles.progressTrack, { backgroundColor: c.chipBg }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.min(progress, 100)}%`, backgroundColor: c.accent },
            ]}
          />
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
  const { colors: c } = useAppAppearance();
  return (
    <LinearGradient
      colors={['#0B1F3A', '#153456', '#1e4a7a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <Text style={styles.heroSub}>
        {stream ? `${stream} journey` : 'Personalized journey'} - complete lessons, earn XP, and climb
        the leaderboard.
      </Text>

      <View style={styles.heroActions}>
        <QuickPressable style={styles.heroPrimaryBtn} onPress={onContinue}>
          <Ionicons name="play" size={16} color={c.primary} />
          <Text style={[styles.heroPrimaryText, { color: c.primary }]}>Continue learning</Text>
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
          <Ionicons name="flag-outline" size={16} color={c.accent} />
          <Text style={styles.goalTitle}>Today's goal</Text>
        </View>
        <Text style={styles.goalPercent}>{profile.dailyGoalPercent}%</Text>
        <Text style={styles.goalMeta}>
          {profile.dailyGoalCompleted} of {profile.dailyGoalTotal} tasks complete
        </Text>
        <View style={styles.goalTrack}>
          <View
            style={[
              styles.goalFill,
              {
                width: `${Math.min(profile.dailyGoalPercent, 100)}%`,
                backgroundColor: c.accent,
              },
            ]}
          />
        </View>
      </View>
    </LinearGradient>
  );
}

const PLACEHOLDER_PROFILE: StudentGamificationProfile = {
  xp: 0,
  coins: 0,
  level: 1,
  levelProgress: 0,
  streak: 0,
  longestStreak: 0,
  rank: null,
  dailyGoalPercent: 0,
  dailyGoalCompleted: 0,
  dailyGoalTotal: 5,
  unlockedBadges: [],
};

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
  const { user } = useAuth();
  const { colors: c } = useAppAppearance();
  const { isTv } = useDeviceFormFactor();
  const tabBarInset = useTabBarBottomInset();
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

      const [data, serverProfile, streakPing, ottCatalog] = await Promise.all([
        fetchDashboardBootstrap(),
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
    } catch {
      setError('Something went wrong. Pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setOttLoading(false);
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
    ? `${bootstrap.user.educationStream} - learn, practice & earn rewards`
    : 'Student - learn, practice & earn rewards';
  const subjects = bootstrap?.subjects ?? [];
  const overallProgress = bootstrap?.user?.overallProgress ?? 0;

  const openPrograms = useCallback(() => openPathsBrowse(router, 'student'), [router]);

  const openExams = useCallback(() => router.push('/student/exams' as '/student/exams'), [router]);

  const openSubject = useCallback(
    (subjectId: string) => {
      if (subjectId) {
        router.push(`/student/subject/${subjectId}` as '/student/subject/1');
        return;
      }
      openPathsBrowse(router, 'student');
    },
    [router],
  );

  const openProgram = useCallback(
    (productCode: string) => navigateToLicensedProgram(router, 'student', productCode || 'ABACUS', user),
    [router],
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
  // Wait for bootstrap before injecting Abacus - otherwise the bundled static
  // poster flashes for ~1s until the API posterUrl arrives.
  const showAbacus = includeAbacus && bootstrap != null;

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    const assigned = sortLicensedProductsByCatalogOrder(
      withLmsAbacusProductAssignments(fromScope, showAbacus),
    );

    return buildDashboardProgramTiles(assigned, { includeAbacus: showAbacus, activeCatalogProducts: bootstrap?.productScope?.catalogProducts ?? null });
  }, [bootstrap, showAbacus]);

  if (error && !bootstrap) {
    return (
      <SafeAreaView style={[styles.errorRoot, { backgroundColor: c.bg }]} edges={['top']}>
        <Ionicons name="cloud-offline-outline" size={40} color={c.textMuted} />
        <Text style={[styles.errorText, { color: c.textMuted }]}>{error}</Text>
        <QuickPressable
          style={[styles.retryBtn, { backgroundColor: c.primary }]}
          onPress={() => void load()}
        >
          <Text style={styles.retryText}>Try again</Text>
        </QuickPressable>
      </SafeAreaView>
    );
  }

  if (isTv) {
    if (!bootstrap) {
      return <LoadingView label="Loading dashboard…" icon="school-outline" />;
    }
    return (
      <StudentTvHomeScreen
        welcomeName={displayName}
        roleCaption={studentCaption}
        bootstrap={bootstrap}
        subjects={subjects}
        ottVideos={ottVideos}
      />
    );
  }

  // Phone/tablet: never block the whole screen on the network - paint the
  // header and layout instantly with placeholder stats, fill in as data lands.
  const gp = profile ?? PLACEHOLDER_PROFILE;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarInset + spacing.lg }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={c.accent} />
        }
      >
        <LmsHomeHeader
          welcomeName={displayName}
          roleCaption={studentCaption}
        />

        <HeroSection
          stream={bootstrap?.user?.educationStream}
          profile={gp}
          onContinue={openPrograms}
          onQuizzes={openPrograms}
          onExams={openExams}
        />

        <View style={styles.statsGrid}>
          <StatChip
            label="XP"
            value={gp.xp.toLocaleString()}
            hint={`Level ${gp.level}`}
            icon="flash-outline"
            iconColor={c.accent}
            progress={gp.levelProgress}
          />
          <StatChip
            label="Coins"
            value={gp.coins}
            hint="Redeem rewards soon"
            icon="logo-bitcoin"
            iconColor="#b45309"
          />
          <StatChip
            label="Streak"
            value={`${gp.streak} days`}
            hint={`Best: ${gp.longestStreak} days`}
            icon="flame-outline"
            iconColor="#ea580c"
          />
          <StatChip
            label="Rank"
            value={gp.rank != null ? `#${gp.rank}` : '-'}
            hint="Class leaderboard"
            icon="trophy-outline"
            iconColor={c.primary}
          />
        </View>

        {myPrograms.length > 0 ? (
          <View style={styles.programsSection}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>{MY_CLASSES_LABEL}</Text>
              <Text style={[styles.sectionSub, { color: c.textMuted }]}>
                Licensed programs for your school
              </Text>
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
                  <Text style={[styles.programTitle, { color: c.text }]} numberOfLines={2}>
                    {tile.name}
                  </Text>
                  <Text style={[styles.programSub, { color: c.textMuted }]} numberOfLines={2}>
                    {tile.subtitle}
                  </Text>
                </QuickPressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {unsubscribedPrograms.length > 0 ? (
          <View style={styles.programsSection}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: c.text }]}>{CENTURY_SKILLS_LABEL}</Text>
              <Text style={[styles.sectionSub, { color: c.textMuted }]}>{CENTURY_SKILLS_SUBTITLE}</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.programsRow}
            >
              {unsubscribedPrograms.map((tile) => (
                <View key={tile.key} style={[styles.programCard, styles.lockedProgramCard]}>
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
                    <View style={styles.lockBadge}>
                      <Ionicons name="lock-closed" size={13} color="#fff" />
                    </View>
                  </LinearGradient>
                  <Text style={[styles.programTitle, { color: c.text }]} numberOfLines={2}>
                    {tile.name}
                  </Text>
                  <Text style={[styles.programSub, { color: c.textMuted }]} numberOfLines={2}>
                    {tile.subtitle}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: c.text }]}>Your subjects</Text>
          <Text style={[styles.sectionSub, { color: c.textMuted }]}>
            Each subject is your personal learning app
          </Text>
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
        ) : loading ? (
          <View
            style={[
              styles.emptySubjects,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <ActivityIndicator color={c.accent} />
            <Text style={[styles.emptySubjectsText, { color: c.textMuted }]}>
              Loading your subjects…
            </Text>
          </View>
        ) : (
          <View
            style={[
              styles.emptySubjects,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <Ionicons name="library-outline" size={32} color={c.textMuted} />
            <Text style={[styles.emptySubjectsText, { color: c.textMuted }]}>
              No subjects assigned yet
            </Text>
          </View>
        )}

        <StudentDashboardOttSection videos={ottVideos} loading={ottLoading} />

        {bootstrap?.stats ? (
          <View
            style={[
              styles.quickStats,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <View style={styles.quickStatItem}>
              <Text style={[styles.quickStatValue, { color: c.text }]}>
                {bootstrap.stats.subjectCount ?? 0}
              </Text>
              <Text style={[styles.quickStatLabel, { color: c.textMuted }]}>Subjects</Text>
            </View>
            <View style={[styles.quickStatDivider, { backgroundColor: c.border }]} />
            <View style={styles.quickStatItem}>
              <Text style={[styles.quickStatValue, { color: c.text }]}>
                {bootstrap.stats.totalContent ?? 0}
              </Text>
              <Text style={[styles.quickStatLabel, { color: c.textMuted }]}>Resources</Text>
            </View>
            <View style={[styles.quickStatDivider, { backgroundColor: c.border }]} />
            <View style={styles.quickStatItem}>
              <Text style={[styles.quickStatValue, { color: c.text }]}>
                {bootstrap.stats.quizCount ?? 0}
              </Text>
              <Text style={[styles.quickStatLabel, { color: c.textMuted }]}>Quizzes</Text>
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {},
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorText: { textAlign: 'center', lineHeight: 22 },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  retryText: { color: '#fff', fontWeight: '700' },

  hero: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: 22,
    padding: spacing.lg,
    overflow: 'hidden',
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  heroSub: {
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.82)',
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
    borderRadius: 12,
  },
  heroPrimaryText: { fontWeight: '700', fontSize: 14 },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: 12,
  },
  heroSecondaryText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  goalCard: {
    marginTop: spacing.lg,
    borderRadius: 16,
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
  goalFill: { height: '100%', borderRadius: 3 },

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
    borderRadius: 18,
    padding: spacing.md,
    borderWidth: 1,
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  statChipHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statChipLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statChipValue: {
    marginTop: 6,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  statChipHint: { marginTop: 2, fontSize: 12 },
  progressTrack: {
    marginTop: spacing.sm,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2 },

  sectionHeader: {
    paddingHorizontal: spacing.md,
    marginTop: spacing.lg + 4,
    marginBottom: spacing.sm,
  },
  sectionTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.2 },
  sectionSub: { marginTop: 4, fontSize: 13 },

  subjectGrid: {
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  subjectCard: {
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: spacing.sm,
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  subjectGradient: { padding: spacing.md, minHeight: 140 },
  subjectTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  subjectIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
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
    borderRadius: 18,
    borderWidth: 1,
    gap: spacing.sm,
  },
  emptySubjectsText: { fontSize: 14 },

  quickStats: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginTop: spacing.lg,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: spacing.md,
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  quickStatItem: { flex: 1, alignItems: 'center' },
  quickStatValue: { fontSize: 22, fontWeight: '800' },
  quickStatLabel: { marginTop: 2, fontSize: 12 },
  quickStatDivider: { width: 1 },

  programsSection: { marginTop: spacing.lg },
  programsRow: { paddingHorizontal: spacing.md, gap: 12, paddingBottom: 4 },
  programCard: { width: 132 },
  lockedProgramCard: { opacity: 0.55 },
  programPoster: {
    height: 168,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#0B1F3A',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  lockBadge: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  programImage: { width: '100%', height: '100%' },
  programTitle: { marginTop: 8, fontSize: 13, fontWeight: '700' },
  programSub: { marginTop: 2, fontSize: 11 },
});
