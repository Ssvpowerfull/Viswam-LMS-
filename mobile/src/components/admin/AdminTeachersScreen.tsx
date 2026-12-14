import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import {
  fetchAdminProductWorkspace,
  fetchAdminTeachers,
  getCachedAdminProductWorkspace,
  summarizeTeacherAssignments,
  type AdminTeacherRow,
} from '@/src/lib/admin-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminTeachersScreen() {
  const { colors } = useAppAppearance();
  const cachedWorkspace = getCachedAdminProductWorkspace();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productCatalog, setProductCatalog] = useState<
    { code?: string; name?: string; structureType?: string }[]
  >(() => cachedWorkspace?.products || []);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);

    setLoadError('');
    const [rows, workspace] = await Promise.allSettled([
      fetchAdminTeachers(),
      fetchAdminProductWorkspace(refresh ? { refresh: true } : undefined),
    ]);
    if (rows.status === 'fulfilled') setTeachers(rows.value);
    else setLoadError(loadErrorMessage(rows.reason, 'teachers'));
    // null workspace = failed read; keep current product names rather than blanking them (HUI-039)
    if (workspace.status === 'fulfilled' && workspace.value) setProductCatalog(workspace.value.products || []);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    const activeTeachers = teachers.filter((t) => t.isActive !== false);
    let withProducts = 0;
    let totalTeachingClasses = 0;

    for (const teacher of activeTeachers) {
      const detail = summarizeTeacherAssignments(teacher, productCatalog);
      if (detail.products.length > 0 || detail.productsLabel) withProducts += 1;
      totalTeachingClasses += detail.totalClasses;
    }

    return {
      assigned: activeTeachers.length,
      withProducts,
      totalTeachingClasses,
    };
  }, [productCatalog, teachers]);

  if (loading) return <LoadingView label="Loading teachers…" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]} edges={['top']}>
      <FlatList
        style={{ backgroundColor: colors.bg }}
        data={teachers}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>Teachers</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {summary.assigned} assigned · {summary.withProducts} with products ·{' '}
              {summary.totalTeachingClasses} classes teaching
            </Text>
            <View style={styles.summaryRow}>
              <SummaryChip
                label="Assigned"
                value={summary.assigned}
                icon="person-outline"
                colors={colors}
              />
              <SummaryChip
                label="With products"
                value={summary.withProducts}
                icon="layers-outline"
                colors={colors}
              />
              <SummaryChip
                label="Classes"
                value={summary.totalTeachingClasses}
                icon="school-outline"
                colors={colors}
              />
            </View>
          </View>
        }
        ListEmptyComponent={
          loadError ? <LoadErrorView message={loadError} onRetry={() => void load(true)} /> : <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Ionicons name="people-outline" size={24} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              No teachers yet. Ask your platform administrator to add teacher accounts.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <TeacherDetailCard teacher={item} productCatalog={productCatalog} colors={colors} />
        )}
      />
    </SafeAreaView>
  );
}

function SummaryChip({
  label,
  value,
  icon,
  colors,
}: {
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
  colors: { surface: string; border: string; text: string; textMuted: string; accent: string };
}) {
  return (
    <View style={[styles.summaryChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Ionicons name={icon} size={14} color={colors.accent} />
      <Text style={[styles.summaryValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

function TeacherDetailCard({
  teacher,
  productCatalog,
  colors,
}: {
  teacher: AdminTeacherRow;
  productCatalog: { code?: string; name?: string; structureType?: string }[];
  colors: {
    surface: string;
    border: string;
    text: string;
    textMuted: string;
    accent: string;
    statsStripBg: string;
  };
}) {
  const detail = summarizeTeacherAssignments(teacher, productCatalog);
  const inactive = teacher.isActive === false;
  const loginId = teacher.username || teacher.email || '-';

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}>
          <Ionicons name="person-outline" size={20} color={Colors.primary} />
        </View>
        <View style={styles.cardHead}>
          <View style={styles.nameRow}>
            <Text style={[styles.cardName, { color: colors.text }]} numberOfLines={1}>
              {teacher.fullName || 'Teacher'}
            </Text>
            {inactive ? (
              <View style={[styles.inactiveBadge, { borderColor: colors.border }]}>
                <Text style={[styles.inactiveBadgeText, { color: colors.textMuted }]}>Inactive</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.cardMeta, { color: colors.textMuted }]} numberOfLines={1}>
            {loginId}
          </Text>
        </View>
        <View style={[styles.classCountBadge, { backgroundColor: colors.statsStripBg }]}>
          <Text style={[styles.classCountValue, { color: colors.text }]}>{detail.totalClasses}</Text>
          <Text style={[styles.classCountLabel, { color: colors.textMuted }]}>
            {detail.totalClasses === 1 ? 'class' : 'classes'}
          </Text>
        </View>
      </View>

      {detail.products.length > 0 ? (
        <View style={styles.productList}>
          {detail.products.map((product) => (
            <View
              key={`${teacher.id}-${product.productCode}`}
              style={[styles.productRow, { borderColor: colors.border }]}
            >
              <View style={styles.productRowHead}>
                <Ionicons name="book-outline" size={14} color={colors.accent} />
                <Text style={[styles.productName, { color: colors.text }]} numberOfLines={1}>
                  {product.productName}
                </Text>
                <Text style={[styles.productClassCount, { color: colors.textMuted }]}>
                  {product.classCount} {product.classCount === 1 ? 'class' : 'classes'}
                </Text>
              </View>
              {product.classLabels.length > 0 ? (
                <Text style={[styles.classLabels, { color: colors.textMuted }]} numberOfLines={2}>
                  Teaching: {product.classLabels.join(', ')}
                </Text>
              ) : (
                <Text style={[styles.classLabels, { color: colors.textMuted }]}>
                  No classes selected for this product
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : detail.productsLabel ? (
        <Text style={[styles.fallbackProducts, { color: colors.textMuted }]} numberOfLines={2}>
          Products: {detail.productsLabel}
        </Text>
      ) : (
        <Text style={[styles.fallbackProducts, { color: colors.textMuted }]}>
          No products assigned yet
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['4'],
    paddingBottom: spacing['4'],
    gap: 8,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  summaryChip: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
  },
  list: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing['10'],
    gap: 10,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHead: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardName: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  inactiveBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  inactiveBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  cardMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  classCountBadge: {
    alignItems: 'center',
    minWidth: 52,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
  },
  classCountValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  classCountLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  productList: {
    gap: 8,
  },
  productRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 4,
  },
  productRowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  productName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  productClassCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  classLabels: {
    fontSize: 12,
    lineHeight: 17,
    paddingLeft: 20,
  },
  fallbackProducts: {
    fontSize: 12,
    lineHeight: 17,
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 10,
    marginTop: spacing['4'],
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
