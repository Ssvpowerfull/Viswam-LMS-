import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  createProductPeriod,
  deleteProductPeriod,
  fetchProductPeriods,
  searchPeriodContentOptions,
  setProductPeriodContents,
  type PeriodAssignSource,
  type ProductPeriod,
} from '@/src/lib/super-admin/periods';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  productLabel,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import { buildSubjectSlots, dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, radius, spacing } from '@/src/theme';
import { findProductByCode, mergeListOnRefresh } from '@/src/lib/super-admin/product-code';

type EditorState = {
  selectedClass: string;
  selectedSubjectId: string;
  searchQ: string;
  pickIds: string[];
  assignSource: PeriodAssignSource | '';
};

const emptyEditor = (): EditorState => ({
  selectedClass: '',
  selectedSubjectId: '',
  searchQ: '',
  pickIds: [],
  assignSource: '',
});

export function SuperAdminPeriodsManager() {
  const [bootLoading, setBootLoading] = useState(true);
  const [periodsLoading, setPeriodsLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [periods, setPeriods] = useState<ProductPeriod[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState>(emptyEditor());
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<{ id: string; title: string; type?: string }[]>([]);
  const [classes, setClasses] = useState<{ _id: string; classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [curriculumLoading, setCurriculumLoading] = useState(false);

  const selectedProduct = useMemo(
    () => findProductByCode(products, productCode),
    [products, productCode],
  );

  const loadProducts = useCallback(async () => {
    setBootLoading(true);
    try {
      const list = await fetchProducts();
      setProducts(list);
      setProductCode((prev) => prev || list[0]?.code || '');
    } finally {
      setBootLoading(false);
    }
  }, []);

  const loadPeriods = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (!productCode) {
        setPeriods([]);
        return;
      }
      if (!silent) setPeriodsLoading(true);
      try {
        const rows = await fetchProductPeriods(productCode);
        setPeriods((prev) => mergeListOnRefresh(prev, rows, silent));
      } finally {
        setPeriodsLoading(false);
      }
    },
    [productCode],
  );

  const syncCurriculum = useCallback(async () => {
    if (!productCode || !selectedProduct) {
      setClasses([]);
      setSubjects([]);
      return;
    }
    setCurriculumLoading(true);
    try {
      const classNums = getProductClassNumbers(selectedProduct);
      let data = await fetchProductCurriculum(productCode);
      if (classNums.length) {
        await provisionProductCurriculum(productCode, { classNumbers: classNums });
        data = await fetchProductCurriculum(productCode);
      }
      setClasses(data.classes);
      setSubjects(data.subjects);
    } finally {
      setCurriculumLoading(false);
    }
  }, [productCode, selectedProduct]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadPeriods();
    void syncCurriculum();
    setExpandedId(null);
    setEditor(emptyEditor());
  }, [productCode, loadPeriods, syncCurriculum]);

  const subjectChips = useMemo(
    () =>
      dedupeChipItems(
        buildSubjectSlots(selectedProduct ?? null, editor.selectedClass, subjects).map((s) => ({
          id: s.id,
          label: s.label,
          key: s.key,
        })),
      ),
    [selectedProduct, editor.selectedClass, subjects],
  );

  const expandedPeriod = periods.find((p) => p.id === expandedId);

  useEffect(() => {
    if (
      !expandedId ||
      !productCode ||
      !editor.assignSource ||
      !editor.selectedClass ||
      !editor.selectedSubjectId
    ) {
      setOptions([]);
      return;
    }
    const t = setTimeout(() => {
      void (async () => {
        setSearching(true);
        const opts = await searchPeriodContentOptions(productCode, editor.searchQ, {
          classNumber: editor.selectedClass,
          subjectId: editor.selectedSubjectId,
          source: editor.assignSource as PeriodAssignSource,
        });
        const inPeriod = new Set((expandedPeriod?.contents || []).map((c) => c.id));
        setOptions(opts.filter((o) => !inPeriod.has(o.id)));
        setSearching(false);
      })();
    }, 300);
    return () => clearTimeout(t);
  }, [
    editor.searchQ,
    editor.assignSource,
    editor.selectedClass,
    editor.selectedSubjectId,
    expandedId,
    productCode,
    expandedPeriod?.contents,
  ]);

  const handleAddPeriod = async () => {
    if (!productCode || !newLabel.trim()) {
      setMsg('Enter a period name');
      return;
    }
    try {
      const created = await createProductPeriod({
        productCode,
        label: newLabel.trim(),
      });
      setNewLabel('');
      await loadPeriods({ silent: true });
      if (created?.id) {
        setExpandedId(created.id);
        setEditor({
          ...emptyEditor(),
          selectedClass: classes[0]?.classNumber || '',
        });
      }
      setMsg('Period created');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed');
    }
  };

  const togglePick = (id: string) => {
    setEditor((e) => ({
      ...e,
      pickIds: e.pickIds.includes(id)
        ? e.pickIds.filter((x) => x !== id)
        : [...e.pickIds, id],
    }));
  };

  const savePicks = async (period: ProductPeriod) => {
    if (!editor.pickIds.length) return;
    setSaving(true);
    try {
      const ids = [...new Set([...period.contents.map((c) => c.id), ...editor.pickIds])];
      await setProductPeriodContents(period.id, productCode, ids);
      await loadPeriods({ silent: true });
      setEditor((e) => ({ ...e, pickIds: [], assignSource: '', searchQ: '' }));
      setMsg('Content added');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const removeContent = async (period: ProductPeriod, contentId: string) => {
    const ids = period.contents.map((c) => c.id).filter((id) => id !== contentId);
    await setProductPeriodContents(period.id, productCode, ids);
    await loadPeriods({ silent: true });
    setMsg('Removed from period');
  };

  const productChips = products.map((p) => ({ id: p.code, label: p.name }));

  if (bootLoading) return <LoadingView label="Loading…" />;

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('Enter') ? 'error' : 'ok'} />
      {productChips.length ? (
        <>
          <Text style={styles.miniLabel}>Product</Text>
          <ChipRow items={productChips} selected={productCode} onSelect={setProductCode} />
        </>
      ) : null}

      <View style={styles.addRow}>
        <SaField
          label="New period"
          value={newLabel}
          onChangeText={setNewLabel}
          placeholder="Period 1"
        />
        <SaButton label="Add period" onPress={() => void handleAddPeriod()} />
      </View>

      {periodsLoading ? (
        <ActivityIndicator color={colors.emerald} style={{ marginTop: 24 }} />
      ) : !periods.length ? (
        <Text style={styles.empty}>No periods for this product. Add one above.</Text>
      ) : (
        periods.map((period) => {
          const open = expandedId === period.id;
          return (
            <View key={period.id} style={[styles.periodCard, open && styles.periodOpen]}>
              <Pressable onPress={() => setExpandedId(open ? null : period.id)}>
                <Text style={styles.periodTitle}>
                  {open ? '▼' : '▶'} {period.label} · {period.contents.length} items
                </Text>
              </Pressable>
              {open ? (
                <View style={styles.periodBody}>
                  {period.contents.map((c) => (
                    <View key={c.id} style={styles.contentRow}>
                      <Text style={styles.contentTitle}>{c.title}</Text>
                      <Text style={styles.contentSub}>
                        {c.type} · {c.contentChannel || 'studio'}
                      </Text>
                      <SaButton
                        label="Remove"
                        variant="danger"
                        onPress={() => void removeContent(period, c.id)}
                      />
                    </View>
                  ))}

                  <SectionTitle>Add content</SectionTitle>
                  {curriculumLoading ? (
                    <ActivityIndicator color={colors.emerald} />
                  ) : (
                    <>
                      <Text style={styles.miniLabel}>Class</Text>
                      <ChipRow
                        items={classes.map((c) => ({
                          id: c.classNumber,
                          label: `Class ${c.classNumber}`,
                        }))}
                        selected={editor.selectedClass}
                        onSelect={(id) =>
                          setEditor((e) => ({
                            ...e,
                            selectedClass: id,
                            selectedSubjectId: '',
                            pickIds: [],
                          }))
                        }
                      />
                      <Text style={styles.miniLabel}>Subject</Text>
                      <ChipRow
                        items={subjectChips}
                        selected={editor.selectedSubjectId}
                        onSelect={(id) =>
                          setEditor((e) => ({ ...e, selectedSubjectId: id, pickIds: [] }))
                        }
                      />
                      <Text style={styles.miniLabel}>Source</Text>
                      <ChipRow
                        items={[
                          { id: 'studio', label: 'Content studio' },
                          { id: 'ott', label: 'Viswam OTT' },
                        ]}
                        selected={editor.assignSource}
                        onSelect={(id) =>
                          setEditor((e) => ({
                            ...e,
                            assignSource: id as PeriodAssignSource,
                            pickIds: [],
                          }))
                        }
                      />
                      <Text style={styles.miniLabel}>Search</Text>
                      <TextInput
                        style={styles.search}
                        value={editor.searchQ}
                        onChangeText={(q) => setEditor((e) => ({ ...e, searchQ: q }))}
                        placeholder="Search titles…"
                        placeholderTextColor={colors.textMuted}
                      />
                      {searching ? (
                        <ActivityIndicator color={colors.emerald} />
                      ) : (
                        options.map((o) => (
                          <Text
                            key={o.id}
                            style={[
                              styles.option,
                              editor.pickIds.includes(o.id) && styles.optionOn,
                            ]}
                            onPress={() => togglePick(o.id)}
                          >
                            {editor.pickIds.includes(o.id) ? '✓ ' : ''}
                            {o.title} ({o.type || 'item'})
                          </Text>
                        ))
                      )}
                      <SaButton
                        label="Add selected to period"
                        onPress={() => void savePicks(period)}
                        loading={saving}
                        disabled={!editor.pickIds.length}
                      />
                    </>
                  )}
                </View>
              ) : null}
              <SaButton
                label="Delete period"
                variant="danger"
                onPress={() => {
                  Alert.alert('Delete period', period.label, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          await deleteProductPeriod(period.id);
                          if (expandedId === period.id) setExpandedId(null);
                          await loadPeriods({ silent: true });
                          setMsg('Period deleted');
                        })();
                      },
                    },
                  ]);
                }}
              />
            </View>
          );
        })
      )}
      {selectedProduct ? (
        <Text style={styles.hint}>
          Periods for {productLabel(productCode, products)} — assign from studio or OTT.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  addRow: { marginVertical: spacing.sm },
  periodCard: {
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  periodOpen: { borderColor: colors.emerald },
  periodTitle: { fontSize: 16, fontWeight: '800', color: colors.navy },
  periodBody: { marginTop: spacing.sm },
  contentRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  contentTitle: { fontWeight: '600', color: colors.text },
  contentSub: { fontSize: 11, color: colors.textMuted },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
    marginVertical: 8,
    backgroundColor: colors.surface,
  },
  option: {
    padding: 10,
    marginBottom: 4,
    borderRadius: radius.sm,
    backgroundColor: '#f8fafc',
    fontSize: 13,
  },
  optionOn: { backgroundColor: colors.surfaceMint, fontWeight: '700' },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: spacing.md },
});
