import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { fetchAbacusPracticeResults } from '@/src/lib/abacus/portal';
import type { AbacusPracticeResult } from '@/src/lib/abacus/types';
import {
  formatPracticeMode,
  formatResultDate,
  scorePercent,
} from '@/src/lib/abacus/practice-utils';
import {
  formatAbacusAccessDisplay,
} from '@/src/lib/abacus/access';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAuth } from '@/src/lib/auth';
import { colors, radius, spacing } from '@/src/theme';
import { PHYSICAL_PRACTICE_LABEL } from '@/src/lib/abacus/practice-utils';

export default function AbacusStudentOverview() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { loading, profile, error, authExpired } = useAbacusPortal();
  const [results, setResults] = useState<AbacusPracticeResult[]>([]);

  useEffect(() => {
    if (!profile) return;
    void fetchAbacusPracticeResults()
      .then(setResults)
      .catch(() => setResults([]));
  }, [profile]);

  const stats = useMemo(() => {
    const total = results.length;
    const assessments = results.filter((r) => r.mode === 'assessment').length;
    const avg = total
      ? Math.round(results.reduce((s, r) => s + scorePercent(r.score, r.total), 0) / total)
      : 0;
    const latest = results[0];
    return { total, assessments, avg, latest };
  }, [results]);

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  if (loading) return <LoadingView label="Loading dashboard…" />;
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.error}>{error || 'Could not load profile'}</Text>
        {authExpired ? (
          <Pressable style={styles.reloginBtn} onPress={() => void handleLogout()}>
            <Text style={styles.reloginText}>Log in again</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AbacusPortalHeader
        portalRole="student"
        title={`Hello, ${profile.user.fullName}`}
        subtitle={profile.school?.name || 'Abacus student portal'}
        badge="Abacus Student"
        onLogout={() => void handleLogout()}
      />

      <View style={styles.grid}>
        <SaStatCard label="Attempts" value={stats.total} icon="bar-chart-outline" accent="emerald" />
        <SaStatCard label="Assessments" value={stats.assessments} icon="clipboard-outline" accent="navy" />
        <SaStatCard label="Average" value={`${stats.avg}%`} icon="trending-up-outline" accent="sky" />
        <SaStatCard
          label="Up to"
          value={formatAbacusAccessDisplay(
            profile.user.accessSummary,
            profile.user.category,
            profile.user.level,
          )}
          hint="Maximum category & level"
          icon="layers-outline"
          accent="gold"
        />
      </View>

      <Text style={styles.section}>Quick access</Text>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/student/practice')}>
        <Text style={styles.tileTitle}>Digital practice</Text>
        <Text style={styles.tileSub}>Solve problems on your phone</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/student/physical')}>
        <Text style={styles.tileTitle}>{PHYSICAL_PRACTICE_LABEL}</Text>
        <Text style={styles.tileSub}>Use your abacus, enter answers</Text>
      </Pressable>
      <Pressable style={styles.tile} onPress={() => router.push('/abacus/student/assessment')}>
        <Text style={styles.tileTitle}>Assessment</Text>
        <Text style={styles.tileSub}>Timed test at your level</Text>
      </Pressable>

      {stats.latest ? (
        <View style={styles.latest}>
          <Text style={styles.latestLabel}>Latest result</Text>
          <Text style={styles.latestValue}>
            {formatPracticeMode(stats.latest.mode)} — {stats.latest.score}/{stats.latest.total}
          </Text>
          <Text style={styles.latestDate}>{formatResultDate(stats.latest.created_at)}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger, textAlign: 'center', lineHeight: 20 },
  reloginBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.emerald,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  reloginText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
  },
  section: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  tile: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tileTitle: { fontWeight: '700', color: colors.text, fontSize: 16 },
  tileSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  latest: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.md,
  },
  latestLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  latestValue: { fontWeight: '700', color: colors.text, marginTop: 4 },
  latestDate: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
