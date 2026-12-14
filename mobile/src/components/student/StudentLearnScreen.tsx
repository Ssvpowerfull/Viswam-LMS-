import { LoadErrorView } from '@/src/components/LoadErrorView';
import { useCallback, useEffect, useState } from 'react';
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
  onPress,
}: {
  subject: DashboardSubject;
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
          {/* no per-subject progress exists; overallProgress was shown here as each subject's % (HUI-090) */}
          {contentCount} resource{contentCount === 1 ? '' : 's'}
        </Text>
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

  // fetchDashboardBootstrap returns null only when the request failed (HUI-091).
  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!getCachedDashboardBootstrap()) setLoading(true);
    try {
      const data = await fetchDashboardBootstrap(isRefresh ? { refresh: true } : undefined).catch(() => null);
      if (data) {
        setBootstrap(data);
        setLoadError('');
      } else {
        // keep the last good subjects on screen instead of replacing them with nothing
        setLoadError('Could not load your subjects. Check your connection and try again.');
      }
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

  const subjects = bootstrap?.subjects ?? [];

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

        {subjects.length > 0 ? (
          <View style={styles.subjectGrid}>
            {subjects.map((subject) => (
              <SubjectCard
                key={subject.id || subject._id || subject.name}
                subject={subject}
                onPress={() => openSubject(subject)}
              />
            ))}
          </View>
        ) : loadError ? (
          <LoadErrorView message={loadError} onRetry={() => void load(true)} />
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
  empty: { alignItems: 'center', gap: 8, paddingVertical: spacing.xl },
  emptyText: { color: colors.textMuted, fontSize: 14 },
});
