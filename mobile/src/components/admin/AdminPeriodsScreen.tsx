import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { DsText, useTheme } from '@/src/design-system';
import { fetchAdminProducts, type AdminProductAssignment } from '@/src/lib/admin-api';
import { fetchAdminPeriods, type SchoolPeriod } from '@/src/lib/periods';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminPeriodsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<AdminProductAssignment[]>([]);
  const [productCode, setProductCode] = useState('');
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);

  const loadProducts = useCallback(async () => {
    const prods = await fetchAdminProducts();
    setProducts(prods);
    if (prods.length && !productCode) setProductCode(prods[0].productCode);
  }, [productCode]);

  const loadPeriods = useCallback(async () => {
    setLoading(true);
    const rows = await fetchAdminPeriods(productCode || undefined);
    setPeriods(rows);
    setLoading(false);
  }, [productCode]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (productCode || products.length === 0) void loadPeriods();
  }, [productCode, products.length, loadPeriods]);

  const sorted = useMemo(
    () => [...periods].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [periods],
  );

  if (loading && !periods.length) return <LoadingView label="Loading periods…" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <DsText variant="h1">Learning periods</DsText>
        <DsText variant="body" color="muted">
          Tap a period to open assigned content
        </DsText>
      </View>

      {products.length > 1 ? (
        <View style={styles.chips}>
          {products.map((p) => {
            const active = productCode === p.productCode;
            return (
              <Pressable
                key={p.productCode}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setProductCode(p.productCode)}
              >
                <DsText variant="caption" style={active ? styles.chipTextActive : undefined}>
                  {p.productName || p.productCode}
                </DsText>
              </Pressable>
            );
          })}
        </View>
      ) : products[0] ? (
        <DsText variant="caption" color="muted" style={styles.productLabel}>
          Product: {products[0].productName || products[0].productCode}
        </DsText>
      ) : null}

      <FlatList
        data={sorted}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <DsText variant="body" color="muted" style={styles.empty}>
            No periods for this product yet. Super admin creates periods in the platform.
          </DsText>
        }
        renderItem={({ item }) => (
          <Pressable
            style={[styles.row, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            onPress={() => router.push(`/admin/period/${item.id}` as '/admin/period/1')}
          >
            <View style={styles.rowIcon}>
              <Ionicons name="time-outline" size={22} color={Colors.primary} />
            </View>
            <View style={styles.rowBody}>
              <DsText variant="label">{item.label}</DsText>
              <DsText variant="caption" color="muted">
                {item.contents.length} items · {item.completedCount ?? 0} done
              </DsText>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.colors.textMuted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: layout.screenPadding, paddingTop: spacing['4'], gap: 4 },
  productLabel: { paddingHorizontal: layout.screenPadding, marginBottom: 8 },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: layout.screenPadding,
    marginBottom: 12,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipTextActive: { color: Colors.primaryForeground, fontWeight: '700' },
  list: { paddingHorizontal: layout.screenPadding, paddingBottom: 48 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 4 },
  empty: { textAlign: 'center', marginTop: 32, paddingHorizontal: 16 },
});
