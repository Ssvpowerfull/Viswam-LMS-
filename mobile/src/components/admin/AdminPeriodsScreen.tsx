import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { TeacherScopeFiltersNative } from '@/src/components/teacher/TeacherScopeFiltersNative';
import { DsText, useTheme } from '@/src/design-system';
import {
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
  teacherClassOptionsFromScope,
  teacherPeriodMatchesFilters,
  teacherSubjectOptionsFromScope,
} from '@/src/lib/admin-api';
import { fetchAdminPeriods, type SchoolPeriod } from '@/src/lib/periods';
import type { TeacherProductScope } from '@/src/lib/teacher-api';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

export function AdminPeriodsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const [loading, setLoading] = useState(true);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [selectedClass, setSelectedClass] = useState('all');
  const [selectedSubject, setSelectedSubject] = useState('all');
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);

  const loadScope = useCallback(async () => {
    const workspace = await fetchAdminProductWorkspace();
    setProductScope(buildSchoolAdminProductScope(workspace));
  }, []);

  useEffect(() => {
    setSelectedClass('all');
    setSelectedSubject('all');
    setPeriods([]);
  }, [selectedProduct]);

  const [loadError, setLoadError] = useState('');
  const loadPeriods = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const rows = await fetchAdminPeriods(
        selectedProduct === 'all' ? undefined : selectedProduct,
      );
      setPeriods(rows);
    } catch (err) {
      setPeriods([]);
      setLoadError(loadErrorMessage(err, 'periods'));
    }
    setLoading(false);
  }, [selectedProduct]);

  useEffect(() => {
    void loadScope();
  }, [loadScope]);

  useEffect(() => {
    void loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    setSelectedSubject('all');
  }, [selectedClass]);

  const classOptionsFromPeriods = useMemo(() => {
    const set = new Set<string>();
    for (const period of periods) {
      for (const item of period.contents || []) {
        const cn = String(item.classNumber || '').trim();
        if (cn) set.add(cn);
      }
    }
    return [...set].sort((a, b) => {
      const na = parseInt(a, 10);
      const nb = parseInt(b, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.localeCompare(b, undefined, { numeric: true });
    });
  }, [periods]);

  const subjectOptionsFromPeriods = useMemo(() => {
    const set = new Set<string>();
    for (const period of periods) {
      for (const item of period.contents || []) {
        if (selectedClass !== 'all' && String(item.classNumber || '').trim() !== selectedClass) {
          continue;
        }
        const name = String(item.subjectName || '')
          .replace(/\s*\([^)]*\)\s*/g, '')
          .trim();
        if (name) set.add(name);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [periods, selectedClass]);

  const classOptions = useMemo(() => {
    const fromScope = teacherClassOptionsFromScope(productScope, selectedProduct);
    return fromScope.length ? fromScope : classOptionsFromPeriods;
  }, [productScope, selectedProduct, classOptionsFromPeriods]);

  const subjectOptions = useMemo(() => {
    const fromScope = teacherSubjectOptionsFromScope(productScope, selectedProduct, selectedClass);
    return fromScope.length ? fromScope : subjectOptionsFromPeriods;
  }, [productScope, selectedProduct, selectedClass, subjectOptionsFromPeriods]);

  const filteredPeriods = useMemo(() => {
    const sorted = [...periods].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    return sorted.filter((period) =>
      teacherPeriodMatchesFilters(period, selectedClass, selectedSubject),
    );
  }, [periods, selectedClass, selectedSubject]);

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.header}>
        <DsText variant="h1">Learning periods</DsText>
        <DsText variant="body" color="muted">
          Tap a period to open assigned content
        </DsText>
      </View>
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
    </View>
  );

  if (loading && !periods.length) return <LoadingView label="Loading periods…" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.colors.background }]} edges={['top']}>
      <FlatList
        data={filteredPeriods}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          loadError ? (
            <LoadErrorView message={loadError} onRetry={() => void loadPeriods()} />
          ) : (
            <DsText variant="body" color="muted" style={styles.empty}>
              {periods.length
                ? 'No periods match your filters. Try a different class or subject.'
                : 'No periods for this product yet. Super admin creates periods in the platform.'}
            </DsText>
          )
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
  headerBlock: { gap: 8, marginBottom: 8 },
  header: { paddingHorizontal: layout.screenPadding, paddingTop: spacing['4'], gap: 4 },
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
