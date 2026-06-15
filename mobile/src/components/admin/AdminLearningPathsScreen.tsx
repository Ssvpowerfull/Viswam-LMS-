import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { TeacherScopeFiltersNative } from '@/src/components/teacher/TeacherScopeFiltersNative';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { DsText, useTheme } from '@/src/design-system';
import {
  adminLearningPathMatchesFilters,
  adminLearningPathSubjectName,
  buildSchoolAdminProductScope,
  fetchAdminLearningPaths,
  fetchAdminProductWorkspace,
  filterLearningPathsToLicensedProducts,
  groupLearningPathsByProduct,
  teacherClassOptionsFromScope,
  teacherSubjectOptionsFromScope,
  type AdminLearningPathRow,
  type AdminProductAssignment,
} from '@/src/lib/admin-api';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { normalizeTeacherProductCode, type TeacherProductScope } from '@/src/lib/teacher-api';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

function subjectLabel(row: AdminLearningPathRow): string {
  if (typeof row.subject === 'object' && row.subject?.name) return row.subject.name;
  if (typeof row.subject === 'string') return row.subject;
  return 'Subject';
}

function toLearningItem(row: AdminLearningPathRow): LearningPathItem {
  return normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
}

export function AdminLearningPathsScreen() {
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<AdminProductAssignment[]>([]);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [items, setItems] = useState<AdminLearningPathRow[]>([]);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [selectedClass, setSelectedClass] = useState('all');
  const [selectedSubject, setSelectedSubject] = useState('all');
  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'admin',
  });

  const load = useCallback(async () => {
    setLoading(true);
    const workspace = await fetchAdminProductWorkspace();
    const scope = buildSchoolAdminProductScope(workspace);
    const prods = scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
    })) ?? [];
    const paths = await fetchAdminLearningPaths();
    setProductScope(scope);
    setProducts(prods);
    setItems(filterLearningPathsToLicensedProducts(paths, prods));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelectedClass('all');
    setSelectedSubject('all');
  }, [selectedProduct]);

  useEffect(() => {
    setSelectedSubject('all');
  }, [selectedClass]);

  const classOptionsFromItems = useMemo(() => {
    const set = new Set<string>();
    for (const row of items) {
      if (selectedProduct !== 'all') {
        if (
          normalizeTeacherProductCode(row.productCode) !==
          normalizeTeacherProductCode(selectedProduct)
        ) {
          continue;
        }
      }
      const cn = String(row.classNumber || '').trim();
      if (cn) set.add(cn);
    }
    return [...set].sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.localeCompare(b, undefined, { numeric: true });
    });
  }, [items, selectedProduct]);

  const subjectOptionsFromItems = useMemo(() => {
    const set = new Set<string>();
    for (const row of items) {
      if (selectedProduct !== 'all') {
        if (
          normalizeTeacherProductCode(row.productCode) !==
          normalizeTeacherProductCode(selectedProduct)
        ) {
          continue;
        }
      }
      if (selectedClass !== 'all' && String(row.classNumber || '').trim() !== selectedClass) {
        continue;
      }
      const name = adminLearningPathSubjectName(row);
      if (name) set.add(name);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [items, selectedProduct, selectedClass]);

  const classOptions = useMemo(() => {
    const fromScope = teacherClassOptionsFromScope(productScope, selectedProduct);
    return fromScope.length ? fromScope : classOptionsFromItems;
  }, [productScope, selectedProduct, classOptionsFromItems]);

  const subjectOptions = useMemo(() => {
    const fromScope = teacherSubjectOptionsFromScope(productScope, selectedProduct, selectedClass);
    return fromScope.length ? fromScope : subjectOptionsFromItems;
  }, [productScope, selectedProduct, selectedClass, subjectOptionsFromItems]);

  const filteredItems = useMemo(
    () =>
      items.filter((row) =>
        adminLearningPathMatchesFilters(row, selectedProduct, selectedClass, selectedSubject),
      ),
    [items, selectedProduct, selectedClass, selectedSubject],
  );

  const groups = useMemo(
    () => groupLearningPathsByProduct(filteredItems, products),
    [filteredItems, products],
  );

  const selected = useMemo(() => {
    if (selectedCode) return groups.find((g) => g.code === selectedCode) ?? null;
    return null;
  }, [groups, selectedCode]);

  const scopeFilters = (
    <TeacherScopeFiltersNative
      productScope={productScope}
      selectedProduct={selectedProduct}
      selectedClass={selectedClass}
      selectedSubject={selectedSubject}
      classOptions={classOptions}
      subjectOptions={subjectOptions}
      onProductChange={setSelectedProduct}
      onClassChange={setSelectedClass}
      onSubjectChange={setSelectedSubject}
    />
  );

  const openItem = (row: AdminLearningPathRow) => {
    openLearningPathItem(toLearningItem(row));
  };

  const renderPathCard = (item: AdminLearningPathRow) => {
    const learningItem = toLearningItem(item);
    const isDoc = isDocumentContent(learningItem);
    const isOtt = isOttVideoContent(learningItem);
    const isVideo = isLearningPathVideoContent(learningItem);
    const canOpen = isDoc || isVideo || isOtt;
    return (
      <Pressable
        style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
        onPress={() => openItem(item)}
        disabled={!canOpen}
      >
        <Ionicons
          name={isDoc ? 'document-text-outline' : isOtt ? 'tv-outline' : 'play-circle-outline'}
          size={22}
          color={Colors.primary}
        />
        <View style={styles.cardBody}>
          <DsText variant="label" numberOfLines={2}>
            {item.title || 'Untitled'}
          </DsText>
          <DsText variant="caption" color="muted">
            {isOtt
              ? 'Viswam OTT · open OTT tab'
              : isDoc
                ? 'Textbook · tap to open'
                : isVideo
                  ? 'Video · tap to play'
                  : `${item.type || 'Content'} · Class ${item.classNumber || '—'} · ${subjectLabel(item)}`}
          </DsText>
        </View>
        {canOpen ? <Ionicons name="chevron-forward" size={20} color={theme.colors.textMuted} /> : null}
      </Pressable>
    );
  };

  if (loading) return <LoadingView label="Loading learning paths…" />;

  if (selected) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
        <Pressable style={styles.backRow} onPress={() => setSelectedCode(null)}>
          <Ionicons name="chevron-back" size={22} color={Colors.primary} />
          <DsText variant="label" style={{ color: Colors.primary }}>
            Products
          </DsText>
        </Pressable>
        <View style={styles.header}>
          <DsText variant="h1">{selected.label}</DsText>
          <DsText variant="body" color="muted">
            {selected.items.length} assigned item{selected.items.length === 1 ? '' : 's'}
          </DsText>
        </View>
        {scopeFilters}
        <FlatList
          data={selected.items}
          keyExtractor={(item) => String(item._id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <DsText variant="body" color="muted" style={styles.empty}>
              No content matches your filters for this product.
            </DsText>
          }
          renderItem={({ item }) => renderPathCard(item)}
        />
        <LearningPathPreviewModal
          preview={preview}
          loading={previewLoading}
          onClose={closePreview}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.code}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
            <View style={styles.header}>
              <DsText variant="h1">Learning paths</DsText>
              <DsText variant="body" color="muted">
                Choose a product to see assigned content
              </DsText>
            </View>
            {scopeFilters}
          </>
        }
        ListEmptyComponent={
          <DsText variant="body" color="muted" style={styles.empty}>
            {items.length
              ? 'No content matches your filters. Try a different product, class, or subject.'
              : 'No products licensed for your school yet.'}
          </DsText>
        }
        renderItem={({ item: group }) => (
          <Pressable
            style={[styles.productRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            onPress={() => setSelectedCode(group.code)}
          >
            <View style={styles.productIcon}>
              <Ionicons name="cube-outline" size={24} color={Colors.accent} />
            </View>
            <View style={styles.cardBody}>
              <DsText variant="label">{group.label}</DsText>
              <DsText variant="caption" color="muted">
                {group.items.length} item{group.items.length === 1 ? '' : 's'}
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
  header: { paddingHorizontal: layout.screenPadding, paddingTop: spacing['4'], gap: 4, marginBottom: 8 },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['2'],
  },
  list: { paddingHorizontal: layout.screenPadding, paddingBottom: 48 },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: spacing['4'],
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  productIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  cardBody: { flex: 1, gap: 4 },
  empty: { textAlign: 'center', marginTop: 32 },
});
