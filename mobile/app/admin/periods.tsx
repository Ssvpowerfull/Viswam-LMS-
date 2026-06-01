import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchAdminPeriods, restudyAdminPeriod, type SchoolPeriod } from '@/src/lib/periods';
import { colors, radius, spacing } from '@/src/theme';

export default function AdminPeriodsScreen() {
  const router = useRouter();
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [restudyBusyId, setRestudyBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setPeriods(await fetchAdminPeriods());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const byProduct = useMemo(() => {
    const map = new Map<string, SchoolPeriod[]>();
    for (const p of periods) {
      const code = p.productCode || 'Other';
      if (!map.has(code)) map.set(code, []);
      map.get(code)!.push(p);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }
    return map;
  }, [periods]);

  const handleRestudy = async (period: SchoolPeriod) => {
    setRestudyBusyId(period.id);
    try {
      const data = await restudyAdminPeriod(period.id);
      setPeriods(data);
      Alert.alert('Re-study', `${period.label} progress was reset.`);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setRestudyBusyId(null);
    }
  };

  if (loading) return <LoadingView label="Loading periods…" />;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title="Learning periods"
        subtitle="Tap a period to open materials"
        badge="Timetable"
      />
      <Text style={styles.caption}>TIMETABLE — TAP A PERIOD TO OPEN</Text>

      {periods.length === 0 ? (
        <Text style={styles.empty}>No periods configured for your school yet.</Text>
      ) : (
        [...byProduct.entries()].map(([code, list]) => (
          <View key={code} style={styles.group}>
            <Text style={styles.groupTitle}>{code}</Text>
            {list.map((period) => {
              const doneSet = new Set((period.completedContentIds || []).map(String));
              const total = period.contents.length;
              const doneCount = period.completedCount ?? doneSet.size;
              const isComplete = !!period.isPeriodComplete;
              const canRestudy = isComplete || doneCount > 0;
              return (
                <View
                  key={period.id}
                  style={[styles.slot, isComplete && styles.slotComplete]}
                >
                  <Pressable
                    style={styles.slotMain}
                    onPress={() => router.push(`/admin/period/${period.id}` as '/admin/period/1')}
                  >
                    <Text style={styles.slotProduct}>{code}</Text>
                    <Text style={styles.slotLabel}>{period.label}</Text>
                    <View style={styles.slotFooter}>
                      <Text style={isComplete ? styles.complete : styles.progress}>
                        {isComplete ? '✓ Complete' : `${doneCount}/${total} done`}
                      </Text>
                      <Text style={styles.chevron}>›</Text>
                    </View>
                  </Pressable>
                  {canRestudy ? (
                    <Pressable
                      style={styles.restudyBtn}
                      disabled={restudyBusyId === period.id}
                      onPress={() => void handleRestudy(period)}
                    >
                      {restudyBusyId === period.id ? (
                        <ActivityIndicator color={colors.emerald} size="small" />
                      ) : (
                        <Text style={styles.restudyText}>Re-study</Text>
                      )}
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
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
  group: { marginBottom: spacing.lg },
  groupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.navy,
    paddingHorizontal: spacing.md,
    marginBottom: 8,
  },
  slot: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  slotComplete: {
    borderColor: 'rgba(16,185,129,0.45)',
    backgroundColor: colors.surfaceMint,
  },
  slotMain: { padding: spacing.md },
  slotProduct: { fontSize: 10, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.5 },
  slotLabel: { fontSize: 18, fontWeight: '800', color: colors.navy, marginTop: 2 },
  slotFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  progress: { fontSize: 12, color: colors.textMuted },
  complete: { fontSize: 12, color: colors.emerald, fontWeight: '700' },
  chevron: { fontSize: 20, color: colors.textMuted },
  restudyBtn: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingVertical: 10,
    alignItems: 'center',
  },
  restudyText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
