import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { fetchTeacherPeriods, type SchoolPeriod } from '@/src/lib/periods';
import { teacherPeriodMatchesFilters } from '@/src/lib/teacher-api';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  productScope: { products?: { productCode: string; productName: string }[] } | null;
  selectedProduct: string;
  classFilter: string;
  subjectFilter: string;
};

export function TeacherPeriodsPanelNative({
  productScope,
  selectedProduct,
  classFilter,
  subjectFilter,
}: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      setPeriods(await fetchTeacherPeriods(selectedProduct === 'all' ? undefined : selectedProduct));
    } catch (err) {
      setPeriods([]);
      setLoadError(loadErrorMessage(err, 'periods'));
    }
    setLoading(false);
  }, [selectedProduct]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredPeriods = useMemo(
    () => periods.filter((period) => teacherPeriodMatchesFilters(period, classFilter, subjectFilter)),
    [periods, classFilter, subjectFilter],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, SchoolPeriod[]>();
    for (const period of filteredPeriods) {
      const code = period.productCode || 'general';
      if (!map.has(code)) map.set(code, []);
      map.get(code)!.push(period);
    }
    for (const list of map.values()) {
      list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    }
    return map;
  }, [filteredPeriods]);

  const productName = (code: string) =>
    productScope?.products?.find((p) => p.productCode === code)?.productName || code;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.emerald} />
        <Text style={styles.loadingText}>Loading periods…</Text>
      </View>
    );
  }

  if (!productScope?.products?.length) {
    return (
      <Text style={styles.empty}>
        No products assigned yet. Periods appear after your school admin assigns book products.
      </Text>
    );
  }

  if (loadError) return <LoadErrorView message={loadError} onRetry={() => void load()} />;

  if (periods.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="time-outline" size={40} color={colors.textMuted} />
        <Text style={styles.emptyTitle}>No periods for your products yet</Text>
        <Text style={styles.empty}>
          Your platform administrator configures learning periods per product.
        </Text>
      </View>
    );
  }

  if (filteredPeriods.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Ionicons name="time-outline" size={40} color={colors.textMuted} />
        <Text style={styles.emptyTitle}>No periods match your filters</Text>
        <Text style={styles.empty}>Try a different assigned class or subject.</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      {[...grouped.entries()].map(([code, list]) => (
        <View key={code} style={styles.section}>
          <Text style={styles.sectionTitle}>{productName(code)}</Text>
          <Text style={styles.sectionMeta}>{list.length} periods</Text>
          {list.map((period) => {
            const total = period.contents?.length || 0;
            return (
              <Pressable
                key={period.id}
                style={styles.card}
                onPress={() => router.push(`/teacher/period/${period.id}` as '/teacher/period/1')}
              >
                <Text style={styles.cardLabel}>{period.label}</Text>
                {period.description ? (
                  <Text style={styles.cardDesc} numberOfLines={2}>
                    {period.description}
                  </Text>
                ) : null}
                <Text style={styles.cardMeta}>
                  {total} material{total === 1 ? '' : 's'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: 32, gap: spacing.md },
  center: { alignItems: 'center', paddingVertical: 32, gap: 8 },
  loadingText: { color: colors.textMuted, fontSize: 14 },
  emptyBox: { alignItems: 'center', paddingVertical: 32, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  empty: { textAlign: 'center', color: colors.textMuted, fontSize: 14, paddingHorizontal: 12 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  sectionMeta: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    backgroundColor: colors.white,
  },
  cardLabel: { fontSize: 16, fontWeight: '700', color: colors.navy },
  cardDesc: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  cardMeta: { fontSize: 12, color: colors.emerald, fontWeight: '600', marginTop: 8 },
});
