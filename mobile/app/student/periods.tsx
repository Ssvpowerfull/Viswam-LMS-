import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchStudentPeriods, type SchoolPeriod } from '@/src/lib/periods';
import { colors, radius, spacing } from '@/src/theme';

export default function StudentPeriodsScreen() {
  const router = useRouter();
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [loading, setLoading] = useState(true);

  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    setLoading(true);
    setLoadError('');
    fetchStudentPeriods()
      .then(setPeriods)
      .catch((err) => setLoadError(loadErrorMessage(err, 'your periods')))
      .finally(() => setLoading(false));
  }, [reloadKey]);

  const sorted = useMemo(
    () => [...periods].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [periods],
  );

  if (loading) return <LoadingView label="Loading periods…" />;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title="My periods"
        subtitle="What to study in each period"
        badge="Timetable"
      />
      <Text style={styles.caption}>TIMETABLE - TAP A PERIOD TO OPEN</Text>

      {loadError ? (
        <LoadErrorView message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : sorted.length === 0 ? (
        <Text style={styles.empty}>No periods assigned yet.</Text>
      ) : (
        sorted.map((period) => (
          <Pressable
            key={period.id}
            style={styles.slot}
            onPress={() => router.push(`/student/period/${period.id}` as '/student/period/1')}
          >
            <Text style={styles.slotLabel}>{period.label}</Text>
            <Text style={styles.slotSub}>{period.contents.length} items</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  caption: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: colors.textMuted,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  slot: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.borderMint,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  slotLabel: { fontSize: 17, fontWeight: '800', color: colors.navy, flex: 1 },
  slotSub: { fontSize: 12, color: colors.textMuted, width: '100%', marginTop: 4 },
  chevron: { fontSize: 22, color: colors.textMuted, marginLeft: 'auto' },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
