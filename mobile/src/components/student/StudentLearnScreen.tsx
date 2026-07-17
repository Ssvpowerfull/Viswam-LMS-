import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import {
  fetchDashboardBootstrap,
  getCachedDashboardBootstrap,
  hydrateStudentDashboardFromDisk,
  type DashboardBootstrap,
  type DashboardSubject,
} from '@/src/lib/student';
import { subjectGradient } from '@/src/lib/gamification';
import { colors, radius, spacing } from '@/src/theme';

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
    <Pressable style={styles.subjectCard} onPress={onPress}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.subjectGradient}>
        <Text style={styles.subjectName} numberOfLines={2}>
          {subject.name}
        </Text>
        <Text style={styles.subjectMeta}>
          {contentCount} resource{contentCount === 1 ? '' : 's'} · {progress}% complete
        </Text>
        <View style={styles.subjectProgressTrack}>
          <View style={[styles.subjectProgressFill, { width: `${Math.min(progress, 100)}%` }]} />
        </View>
      </LinearGradient>
    </Pressable>
  );
}

export function StudentLearnScreen() {
  const router = useRouter();
  const cachedBootstrap = getCachedDashboardBootstrap();
  const [bootstrap, setBootstrap] = useState<DashboardBootstrap | null>(() => cachedBootstrap ?? null);
  const [loading, setLoading] = useState(!cachedBootstrap);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!getCachedDashboardBootstrap()) setLoading(true);
    try {
      const data = await fetchDashboardBootstrap(isRefresh ? { refresh: true } : undefined);
      setBootstrap(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const disk = await hydrateStudentDashboardFromDisk();
      if (disk) {
        setBootstrap((prev) => prev ?? disk);
        setLoading(false);
      }
    })();
    void load();
  }, [load]);

  const overallProgress = bootstrap?.user?.overallProgress ?? 0;
  const subjects = bootstrap?.subjects ?? [];

  const subjectCards = useMemo(
    () =>
      subjects.map((subject) => ({
        subject,
        progress: overallProgress,
      })),
    [subjects, overallProgress],
  );

  const openSubject = (subject: DashboardSubject) => {
    const id = String(subject.id || subject._id || '').trim();
    if (!id) return;
    router.push(`/student/subject/${id}` as '/student/subject/1');
  };

  if (loading && !bootstrap) {
    return <LoadingView label="Loading your subjects…" />;
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.navy} />
        }
      >
        <Text style={styles.title}>Learn</Text>
        <Text style={styles.subtitle}>Open a subject to study lessons, videos, and textbooks</Text>

        <Pressable style={styles.periodsCard} onPress={() => router.push('/student/periods')}>
          <View style={styles.periodsIcon}>
            <Ionicons name="calendar-outline" size={22} color={colors.navy} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.periodsTitle}>My periods</Text>
            <Text style={styles.periodsSub}>Timetable and period-wise study plan</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
        </Pressable>

        <Text style={styles.sectionTitle}>Your subjects</Text>

        {subjectCards.length > 0 ? (
          <View style={styles.subjectGrid}>
            {subjectCards.map(({ subject, progress }) => (
              <SubjectCard
                key={subject.id || subject._id || subject.name}
                subject={subject}
                progress={progress}
                onPress={() => openSubject(subject)}
              />
            ))}
          </View>
        ) : (
          <View style={styles.empty}>
            <Ionicons name="library-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptyText}>No subjects assigned yet</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  title: { fontSize: 28, fontWeight: '800', color: colors.navy, letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  periodsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  periodsIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodsTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  periodsSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.navy, marginTop: spacing.sm },
  subjectGrid: { gap: spacing.sm },
  subjectCard: { borderRadius: radius.xl, overflow: 'hidden' },
  subjectGradient: { padding: spacing.lg, minHeight: 120, justifyContent: 'flex-end' },
  subjectName: { fontSize: 18, fontWeight: '800', color: '#fff' },
  subjectMeta: { fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 4 },
  subjectProgressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.25)',
    marginTop: 10,
    overflow: 'hidden',
  },
  subjectProgressFill: { height: '100%', backgroundColor: '#fff', borderRadius: 2 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: spacing.xl },
  emptyText: { color: colors.textMuted, fontSize: 14 },
});
