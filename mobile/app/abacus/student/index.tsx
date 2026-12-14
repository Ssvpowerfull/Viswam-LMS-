import { useEffect, useMemo, useState } from 'react';
import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { AbacusQuickAccessTile } from '@/src/components/abacus/AbacusQuickAccessTile';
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
  formatAbacusCeilingLabel,
} from '@/src/lib/abacus/access';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAuth } from '@/src/lib/auth';
import { isLmsAbacusEmbed } from '@/src/lib/product-access';
import { colors, radius, spacing } from '@/src/theme';
import { PHYSICAL_PRACTICE_LABEL } from '@/src/lib/abacus/practice-utils';

export default function AbacusStudentOverview() {
  const router = useRouter();
  const { signOut, user } = useAuth();
  const { loading, profile, error, authExpired } = useAbacusPortal();
  const [results, setResults] = useState<AbacusPracticeResult[]>([]);
  const [resultsError, setResultsError] = useState('');
  const [resultsReload, setResultsReload] = useState(0);

  useEffect(() => {
    if (!profile) return;
    setResultsError('');
    void fetchAbacusPracticeResults()
      .then(setResults)
      .catch((err) => {
        setResults([]);
        setResultsError(loadErrorMessage(err, 'your practice results'));
      });
  }, [profile, resultsReload]);

  const stats = useMemo(() => {
    const total = results.length;
    const assessments = results.filter((r) => r.mode === 'assessment').length;
    const avg = total
      ? Math.round(results.reduce((s, r) => s + scorePercent(r.score, r.total), 0) / total)
      : 0;
    const latest = results[0];
    return { total, assessments, avg, latest };
  }, [results]);

  if (loading) return <LoadingView label="Loading dashboard…" />;
  if (isLmsAbacusEmbed(user)) {
    return <Redirect href="/student/abacus" />;
  }

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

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
        showModeNav={false}
        title={`Hello, ${profile.user.fullName}`}
        subtitle={profile.school?.name || 'Abacus student portal'}
        badge="Abacus Student"
        onLogout={() => void handleLogout()}
      />

      {resultsError ? (
        <LoadErrorView message={resultsError} onRetry={() => setResultsReload((n) => n + 1)} />
      ) : null}
      <View style={styles.grid}>
        <SaStatCard label="Attempts" value={resultsError ? '—' : stats.total} icon="bar-chart-outline" accent="emerald" />
        <SaStatCard label="Assessments" value={resultsError ? '—' : stats.assessments} icon="clipboard-outline" accent="navy" />
        <SaStatCard label="Average" value={resultsError ? '—' : `${stats.avg}%`} icon="trending-up-outline" accent="sky" />
        <SaStatCard
          label="Assigned up to"
          value={formatAbacusCeilingLabel(profile.user.category, profile.user.level)}
          hint="Category & level ceiling"
          icon="flag-outline"
          accent="gold"
        />
        <SaStatCard
          label="Unlocked"
          value={formatAbacusAccessDisplay(
            profile.user.accessSummary,
            profile.user.category,
            profile.user.level,
          )}
          hint="All prior levels in the Abacus flow"
          icon="layers-outline"
          accent="navy"
          valueSingleLine
          fullWidth
        />
      </View>

      <Text style={styles.section}>Quick access</Text>
      <AbacusQuickAccessTile
        title="Digital practice"
        subtitle="Solve problems on your phone"
        onPress={() => router.push('/abacus/student/practice')}
      />
      <AbacusQuickAccessTile
        title={PHYSICAL_PRACTICE_LABEL}
        subtitle="Use your abacus, enter answers"
        onPress={() => router.push('/abacus/student/physical')}
      />
      <AbacusQuickAccessTile
        title="Assessment"
        subtitle="Timed test at your level"
        onPress={() => router.push('/abacus/student/assessment')}
      />

      {stats.latest ? (
        <View style={styles.latest}>
          <Text style={styles.latestLabel}>Latest result</Text>
          <Text style={styles.latestValue}>
            {formatPracticeMode(stats.latest.mode)} - {stats.latest.score}/{stats.latest.total}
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
