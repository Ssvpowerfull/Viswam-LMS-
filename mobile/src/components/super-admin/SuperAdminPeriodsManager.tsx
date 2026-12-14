import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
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
  createProductPeriodSubtopic,
  deleteProductPeriod,
  deleteProductPeriodSubtopic,
  fetchProductPeriods,
  periodContentIds,
  searchPeriodContentOptions,
  setProductPeriodContents,
  setProductPeriodSubtopicContents,
  type PeriodAssignSource,
  type PeriodSubtopic,
  type ProductPeriod,
} from '@/src/lib/super-admin/periods';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  hydrateProductsCache,
  normalizeClassNumber,
  productLabel,
  provisionProductCurriculum,
  updateProduct,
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
  const [newSubtopicLabel, setNewSubtopicLabel] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedSubtopicId, setExpandedSubtopicId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState>(emptyEditor());
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<{ id: string; title: string; type?: string }[]>([]);
  const [classes, setClasses] = useState<{ _id: string; classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [togglingMode, setTogglingMode] = useState(false);

  const selectedProduct = useMemo(
    () => findProductByCode(products, productCode),
    [products, productCode],
  );

  const useSubtopics = !!selectedProduct?.periodUseSubtopics;

  const loadProducts = useCallback(async () => {
    setBootLoading(true);
    try {
      // Cached seed lets periods/curriculum requests start without waiting.
      const cached = await hydrateProductsCache();
      if (cached?.length) {
        setProducts(cached);
        setProductCode((prev) => prev || cached[0]?.code || '');
        setBootLoading(false);
      }
      const list = await fetchProducts();
      if (list.length) {
        setProducts(list);
        setProductCode((prev) => prev || list[0]?.code || '');
      }
    } finally {
      setBootLoading(false);
    }
  }, []);

  const [periodsError, setPeriodsError] = useState('');
  const loadPeriods = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (!productCode) {
        setPeriods([]);
        return;
      }
      if (!silent) setPeriodsLoading(true);
      setPeriodsError('');
      try {
        const rows = await fetchProductPeriods(productCode);
        setPeriods((prev) => mergeListOnRefresh(prev, rows, silent));
      } catch (err) {
        if (!silent) setPeriods([]);
        setPeriodsError(loadErrorMessage(err, 'periods'));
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
      const existingClassNums = new Set(
        (data?.classes || []).map((c) => normalizeClassNumber(String(c.classNumber))),
      );
      const needsProvision =
        classNums.length > 0 &&
        classNums.some((n) => !existingClassNums.has(normalizeClassNumber(n)));

      if (needsProvision) {
        await provisionProductCurriculum(productCode, { classNumbers: classNums });
        data = await fetchProductCurriculum(productCode);
      }
      if (data) {
        setClasses(data.classes);
        setSubjects(data.subjects);
      }
    } finally {
      setCurriculumLoading(false);
    }
  }, [productCode, selectedProduct]);

  const handleTogglePeriodMode = useCallback(
    async (enabled: boolean) => {
      if (!selectedProduct || togglingMode) return;
      setTogglingMode(true);
      setExpandedId(null);
      setExpandedSubtopicId(null);
      setEditor(emptyEditor());
      try {
        const res = await updateProduct(selectedProduct.code, { periodUseSubtopics: enabled });
        if (!res.ok) {
          setMsg(res.message || 'Failed to update period mode');
          return;
        }
        setProducts((prev) =>
          prev.map((p) =>
            p.code === selectedProduct.code ? { ...p, periodUseSubtopics: enabled } : p,
          ),
        );
        setMsg(
          enabled
            ? 'Subtopic mode: Period → Subtopic → Videos'
            : 'Classic mode: Period → Videos directly',
        );
        await loadPeriods({ silent: true });
      } finally {
        setTogglingMode(false);
      }
    },
    [selectedProduct, togglingMode, loadPeriods],
  );

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadPeriods();
    void syncCurriculum();
    setExpandedId(null);
    setExpandedSubtopicId(null);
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
  const expandedSubtopic = expandedPeriod?.subtopics?.find((st) => st.id === expandedSubtopicId);

  useEffect(() => {
    const subtopicReady = useSubtopics ? !!expandedSubtopicId : true;
    if (
      !expandedId ||
      !subtopicReady ||
      !productCode ||
      !editor.assignSource ||
      !editor.selectedClass ||
      !editor.selectedSubjectId ||
      !expandedPeriod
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
        const inPeriod = useSubtopics
          ? periodContentIds(expandedPeriod)
          : new Set((expandedPeriod.contents || []).map((c) => c.id));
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
    expandedSubtopicId,
    productCode,
    expandedPeriod,
    useSubtopics,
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
        setExpandedSubtopicId(null);
        setEditor({
          ...emptyEditor(),
          selectedClass: classes[0]?.classNumber || '',
        });
      }
      setMsg(useSubtopics ? 'Period created - add subtopics inside it' : 'Period created - add content inside it');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Failed');
    }
  };

  const handleAddSubtopic = async (period: ProductPeriod) => {
    if (!newSubtopicLabel.trim()) {
      setMsg('Enter a subtopic name');
      return;
    }
    try {
      const updated = await createProductPeriodSubtopic(period.id, {
        label: newSubtopicLabel.trim(),
      });
      setNewSubtopicLabel('');
      await loadPeriods({ silent: true });
      const createdSt = updated?.subtopics?.[updated.subtopics.length - 1];
      if (createdSt?.id) {
        setExpandedSubtopicId(createdSt.id);
        setEditor((e) => ({
          ...emptyEditor(),
          selectedClass: e.selectedClass || classes[0]?.classNumber || '',
        }));
      }
      setMsg('Subtopic created - add videos inside it');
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

  const savePicks = async (period: ProductPeriod, subtopic: PeriodSubtopic) => {
    if (!editor.pickIds.length) return;
    setSaving(true);
    try {
      const ids = [...new Set([...subtopic.contents.map((c) => c.id), ...editor.pickIds])];
      await setProductPeriodSubtopicContents(period.id, subtopic.id, productCode, ids);
      await loadPeriods({ silent: true });
      setEditor((e) => ({ ...e, pickIds: [], assignSource: '', searchQ: '' }));
      setMsg('Videos added to subtopic');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const removeContent = async (
    period: ProductPeriod,
    subtopic: PeriodSubtopic,
    contentId: string,
  ) => {
    const ids = subtopic.contents.map((c) => c.id).filter((id) => id !== contentId);
    await setProductPeriodSubtopicContents(period.id, subtopic.id, productCode, ids);
    await loadPeriods({ silent: true });
    setMsg('Removed from subtopic');
  };

  const savePicksFlat = async (period: ProductPeriod) => {
    if (!editor.pickIds.length) return;
    setSaving(true);
    try {
      const ids = [...new Set([...period.contents.map((c) => c.id), ...editor.pickIds])];
      await setProductPeriodContents(period.id, productCode, ids);
      await loadPeriods({ silent: true });
      setEditor((e) => ({ ...e, pickIds: [], assignSource: '', searchQ: '' }));
      setMsg('Content added to period');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const removeContentFlat = async (period: ProductPeriod, contentId: string) => {
    const ids = period.contents.map((c) => c.id).filter((id) => id !== contentId);
    await setProductPeriodContents(period.id, productCode, ids);
    await loadPeriods({ silent: true });
    setMsg('Removed from period');
  };

  const renderContentPicker = (period: ProductPeriod, subtopic?: PeriodSubtopic) => (
    <>
      <SectionTitle>
        Add {useSubtopics && subtopic ? `videos to ${subtopic.label}` : 'content to period'}
      </SectionTitle>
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
            onSelect={(id) => setEditor((e) => ({ ...e, selectedSubjectId: id, pickIds: [] }))}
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
            placeholder="Search video titles…"
            placeholderTextColor={colors.textMuted}
          />
          {searching ? (
            <ActivityIndicator color={colors.emerald} />
          ) : (
            options.map((o) => (
              <Text
                key={o.id}
                style={[styles.option, editor.pickIds.includes(o.id) && styles.optionOn]}
                onPress={() => togglePick(o.id)}
              >
                {editor.pickIds.includes(o.id) ? '✓ ' : ''}
                {o.title} ({o.type || 'video'})
              </Text>
            ))
          )}
      <SaButton
        label={useSubtopics ? 'Add selected videos' : 'Add selected to period'}
        onPress={() =>
          void (useSubtopics && subtopic ? savePicks(period, subtopic) : savePicksFlat(period))
        }
        loading={saving}
        disabled={!editor.pickIds.length}
      />
        </>
      )}
    </>
  );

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

      {selectedProduct ? (
        <View style={styles.modeCard}>
          <View style={styles.toggleRow}>
            <View style={styles.toggleText}>
              <Text style={styles.toggleLabel}>Period subtopics</Text>
              <Text style={styles.toggleHint}>
                {useSubtopics
                  ? 'On: Period → Subtopic → Videos'
                  : 'Off: Period → Videos directly (classic)'}
              </Text>
            </View>
            <Switch
              value={useSubtopics}
              onValueChange={(v) => void handleTogglePeriodMode(v)}
              disabled={togglingMode}
              trackColor={{ false: colors.border, true: colors.emerald }}
            />
          </View>
        </View>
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
      ) : periodsError ? (
        <LoadErrorView message={periodsError} onRetry={() => void loadPeriods()} />
      ) : !periods.length ? (
        <Text style={styles.empty}>No periods for this product. Add one above.</Text>
      ) : (
        periods.map((period) => {
          const open = expandedId === period.id;
          const subtopicCount = period.subtopics?.length || 0;
          const itemCount = period.contents.length;
          return (
            <View key={period.id} style={[styles.periodCard, open && styles.periodOpen]}>
              <Pressable
                onPress={() => {
                  setExpandedId(open ? null : period.id);
                  setExpandedSubtopicId(null);
                  setEditor(emptyEditor());
                }}
              >
                <Text style={styles.periodTitle}>
                  {open ? '▼' : '▶'} {period.label}
                  {useSubtopics
                    ? ` · ${subtopicCount} subtopic${subtopicCount === 1 ? '' : 's'}`
                    : ''}{' '}
                  · {itemCount} item{itemCount === 1 ? '' : 's'}
                </Text>
              </Pressable>
              {open ? (
                <View style={styles.periodBody}>
                  {useSubtopics ? (
                    <>
                      <Text style={styles.structureHint}>
                        Subtopic layout: add subtopics, then attach videos inside each one.
                      </Text>
                      <View style={styles.addRow}>
                        <SaField
                          label="New subtopic"
                          value={newSubtopicLabel}
                          onChangeText={setNewSubtopicLabel}
                          placeholder="e.g. Algebra basics"
                        />
                        <SaButton
                          label="Add subtopic"
                          onPress={() => void handleAddSubtopic(period)}
                        />
                      </View>
                      {!period.subtopics?.length ? (
                        <Text style={styles.emptySub}>
                          No subtopics yet. Add one above, then open it to attach videos.
                        </Text>
                      ) : (
                        period.subtopics.map((st) => {
                          const stOpen = expandedSubtopicId === st.id;
                          return (
                            <View
                              key={st.id}
                              style={[styles.subtopicCard, stOpen && styles.subtopicOpen]}
                            >
                              <Pressable
                                onPress={() => {
                                  setExpandedSubtopicId(stOpen ? null : st.id);
                                  setEditor((e) => ({
                                    ...emptyEditor(),
                                    selectedClass: e.selectedClass || classes[0]?.classNumber || '',
                                  }));
                                }}
                              >
                                <Text style={styles.subtopicTitle}>
                                  {stOpen ? '▼' : '▶'} {st.label} · {st.contents.length} video
                                  {st.contents.length === 1 ? '' : 's'}
                                </Text>
                              </Pressable>
                              {stOpen ? (
                                <View style={styles.subtopicBody}>
                                  {st.contents.map((c) => (
                                    <View key={c.id} style={styles.contentRow}>
                                      <Text style={styles.contentTitle}>{c.title}</Text>
                                      <Text style={styles.contentSub}>
                                        {c.type} · {c.contentChannel || 'studio'}
                                      </Text>
                                      <SaButton
                                        label="Remove"
                                        variant="danger"
                                        onPress={() => void removeContent(period, st, c.id)}
                                      />
                                    </View>
                                  ))}
                                  {renderContentPicker(period, st)}
                                  <SaButton
                                    label="Delete subtopic"
                                    variant="danger"
                                    onPress={() => {
                                      Alert.alert('Delete subtopic', st.label, [
                                        { text: 'Cancel', style: 'cancel' },
                                        {
                                          text: 'Delete',
                                          style: 'destructive',
                                          onPress: () => {
                                            void (async () => {
                                              await deleteProductPeriodSubtopic(period.id, st.id);
                                              if (expandedSubtopicId === st.id) {
                                                setExpandedSubtopicId(null);
                                              }
                                              await loadPeriods({ silent: true });
                                              setMsg('Subtopic deleted');
                                            })();
                                          },
                                        },
                                      ]);
                                    }}
                                  />
                                </View>
                              ) : null}
                            </View>
                          );
                        })
                      )}
                    </>
                  ) : (
                    <>
                      <Text style={styles.structureHint}>
                        Classic layout: add content directly to this period.
                      </Text>
                      {period.contents.length === 0 ? (
                        <Text style={styles.emptySub}>No content yet - add below.</Text>
                      ) : (
                        period.contents.map((c) => (
                          <View key={c.id} style={styles.contentRow}>
                            <Text style={styles.contentTitle}>{c.title}</Text>
                            <Text style={styles.contentSub}>
                              {c.type} · {c.contentChannel || 'studio'}
                            </Text>
                            <SaButton
                              label="Remove"
                              variant="danger"
                              onPress={() => void removeContentFlat(period, c.id)}
                            />
                          </View>
                        ))
                      )}
                      {renderContentPicker(period)}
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
          Periods for {productLabel(productCode, products)} - applies to all schools on this product.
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
  structureHint: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: spacing.sm,
    lineHeight: 18,
  },
  modeCard: {
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: spacing.sm,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toggleText: { flex: 1 },
  toggleLabel: { fontSize: 13, fontWeight: '700', color: colors.navy },
  toggleHint: { fontSize: 11, color: colors.textMuted, marginTop: 2, lineHeight: 16 },
  subtopicCard: {
    marginTop: 8,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fafafa',
  },
  subtopicOpen: { borderColor: colors.emerald, backgroundColor: colors.surfaceMint },
  subtopicTitle: { fontSize: 14, fontWeight: '700', color: colors.navy },
  subtopicBody: { marginTop: spacing.sm },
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
  emptySub: { fontSize: 13, color: colors.textMuted, paddingVertical: spacing.sm },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: spacing.md },
});
