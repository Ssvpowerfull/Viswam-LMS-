import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { ChipRow, SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaEmptyState, SaPanel } from '@/src/components/super-admin/premium-ui';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { TopicPathContentEditor } from '@/src/components/super-admin/TopicPathContentEditor';
import {
  adminLearningPathSubjectName,
  groupLearningPathsByTopic,
  type AdminLearningPathRow,
} from '@/src/lib/admin-api';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
import {
  loadStreamingLearningPathCatalog,
  resolvePathRowProductCode,
} from '@/src/lib/learning-paths-catalog';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import {
  assignContentToTopic,
  deleteChannelContent,
  reorderChannelContent,
} from '@/src/lib/super-admin/content';
import { findProductByCode, sameProductCode } from '@/src/lib/super-admin/product-code';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  isLevelBasedProduct,
  normalizeClassNumber,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import {
  buildSubjectCurriculumSlots,
  dedupeChipItems,
  extractPlainSubjectName,
} from '@/src/lib/super-admin/subject-slots';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { colors } from '@/src/theme';

type ProductGroup = {
  code: string;
  label: string;
  items: AdminLearningPathRow[];
  topicCount: number;
  isUnassigned?: boolean;
};

const UNASSIGNED_PRODUCT_CODE = '__UNASSIGNED__';

type ActiveTopic = {
  key: string;
  label: string;
  classNumber: string;
  subjectId: string;
  subtitle: string;
};

function rowTopicKey(row: AdminLearningPathRow): string {
  return topicKeyFromMeta(String(row.classNumber || ''), adminLearningPathSubjectName(row));
}

function topicKeyFromMeta(classNumber: string, subjectName: string): string {
  const subject = extractPlainSubjectName(subjectName) || 'General';
  const classNum = String(classNumber || '').trim();
  return classNum ? `${classNum}::${subject.toLowerCase()}` : subject.toLowerCase();
}

function pathRowSubjectId(row: AdminLearningPathRow): string {
  const s = row.subject;
  if (s && typeof s === 'object' && s._id) return String(s._id);
  return '';
}

function groupProductsWithTopics(
  items: AdminLearningPathRow[],
  products: Product[],
): ProductGroup[] {
  const normalized = items.map((row) => {
    const productCode = resolvePathRowProductCode(row) || row.productCode;
    return productCode && productCode !== row.productCode ? { ...row, productCode } : row;
  });

  const groups: ProductGroup[] = products.map((p) => {
    const filtered = normalized.filter((row) => sameProductCode(row.productCode, p.code));
    const sorted = sortByCatalogOrder(filtered);
    return {
      code: p.code,
      label: p.name || p.code,
      items: sorted,
      topicCount: groupLearningPathsByTopic(sorted).length,
    };
  });

  const orphans = sortByCatalogOrder(
    normalized.filter((row) => {
      const code = resolvePathRowProductCode(row);
      if (!code) return true;
      return !products.some((p) => sameProductCode(p.code, code));
    }),
  );

  if (orphans.length) {
    groups.unshift({
      code: UNASSIGNED_PRODUCT_CODE,
      label: 'Other / no product tag',
      items: orphans,
      topicCount: groupLearningPathsByTopic(orphans).length,
      isUnassigned: true,
    });
  }

  return groups.sort((a, b) => {
    if (a.items.length !== b.items.length) return b.items.length - a.items.length;
    return a.label.localeCompare(b.label);
  });
}

function NavBack({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.backRow} onPress={onPress}>
      <Ionicons name="chevron-back" size={20} color={colors.navy} />
      <Text style={styles.backLabel}>{label}</Text>
    </Pressable>
  );
}

export function SuperAdminPathsManager() {
  const [bootLoading, setBootLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<AdminLearningPathRow[]>([]);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');

  const [selectedProductCode, setSelectedProductCode] = useState<string | null>(null);
  const [activeTopic, setActiveTopic] = useState<ActiveTopic | null>(null);

  const [classes, setClasses] = useState<{ classNumber: string; label?: string }[]>([]);
  const [subjects, setSubjects] = useState<
    { _id: string; name: string; classNumber?: string; board?: string }[]
  >([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [showNewTopic, setShowNewTopic] = useState(false);
  const [importing, setImporting] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);

  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'super-admin',
  });

  const selectedProduct = useMemo(
    () => findProductByCode(products, selectedProductCode || ''),
    [products, selectedProductCode],
  );

  const productGroups = useMemo(
    () => groupProductsWithTopics(items, products),
    [items, products],
  );

  const selectedProductGroup = useMemo(
    () => productGroups.find((g) => g.code === selectedProductCode) ?? null,
    [productGroups, selectedProductCode],
  );

  const isUnassignedProduct = selectedProductGroup?.isUnassigned === true;

  const topicGroups = useMemo(
    () => (selectedProductGroup ? groupLearningPathsByTopic(selectedProductGroup.items) : []),
    [selectedProductGroup],
  );

  const topicItems = useMemo(() => {
    if (!activeTopic) return [];
    const group = topicGroups.find((t) => t.key === activeTopic.key);
    if (group) return group.items;
    return selectedProductGroup?.items.filter((row) => rowTopicKey(row) === activeTopic.key) ?? [];
  }, [activeTopic, topicGroups, selectedProductGroup]);

  const importCandidates = useMemo(() => {
    if (!selectedProductCode || !activeTopic || isUnassignedProduct) return [];
    return items.filter((row) => {
      if (!sameProductCode(row.productCode, selectedProductCode)) return false;
      return rowTopicKey(row) !== activeTopic.key;
    });
  }, [items, selectedProductCode, activeTopic, isUnassignedProduct]);

  const subjectSlots = useMemo(
    () => buildSubjectCurriculumSlots(selectedProduct ?? null, classNum, subjects),
    [selectedProduct, classNum, subjects],
  );

  const chipSubjects = useMemo(
    () =>
      dedupeChipItems(
        subjectSlots
          .filter((s) => s.provisioned && s.subjectId)
          .map((s) => ({ id: s.subjectId!, label: s.name, key: s.key })),
      ),
    [subjectSlots],
  );

  const catalogStats = useMemo(() => {
    const youtube = items.filter((r) => String(r.contentChannel || '').toLowerCase() !== 'ott').length;
    const ott = items.filter((r) => String(r.contentChannel || '').toLowerCase() === 'ott').length;
    return { total: items.length, youtube, ott };
  }, [items]);

  const levelBased = isLevelBasedProduct(selectedProduct);
  const classUnit = levelBased ? 'level' : 'class';

  const reloadItems = useCallback(async () => {
    const catalog = await loadStreamingLearningPathCatalog('super-admin');
    setItems(catalog.items);
    return catalog.items;
  }, []);

  const loadBase = useCallback(async () => {
    setBootLoading(true);
    try {
      const [prods, loadedItems] = await Promise.all([fetchProducts(), reloadItems()]);
      setProducts(prods);
      if (!loadedItems.length) {
        setMsg('No path content returned — check backend connection and reload the app.');
      }
    } finally {
      setBootLoading(false);
    }
  }, [reloadItems]);

  const syncCurriculumForProduct = useCallback(async () => {
    if (
      !selectedProductCode ||
      selectedProductCode === UNASSIGNED_PRODUCT_CODE ||
      !selectedProduct
    ) {
      setClasses([]);
      setSubjects([]);
      setCurriculumLoading(false);
      return;
    }
    const classNumbers = getProductClassNumbers(selectedProduct);
    setCurriculumLoading(true);
    let data = await fetchProductCurriculum(selectedProductCode);

    const existingClassNums = new Set(
      (data?.classes || []).map((c) => normalizeClassNumber(String(c.classNumber))),
    );
    const needsProvision =
      classNumbers.length > 0 &&
      classNumbers.some((n) => !existingClassNums.has(normalizeClassNumber(n)));

    if (needsProvision) {
      setProvisioning(true);
      const result = await provisionProductCurriculum(selectedProductCode, { classNumbers });
      setProvisioning(false);
      if (!result.ok) {
        setMsg(result.message || 'Could not sync curriculum');
      } else {
        data = await fetchProductCurriculum(selectedProductCode);
      }
    }

    if (data) {
      setClasses(data.classes);
      setSubjects(data.subjects);
      setClassNum((prev) => {
        if (prev && data.classes.some((c) => String(c.classNumber) === prev)) return prev;
        if (classNumbers.length) return classNumbers[0];
        return data.classes[0]?.classNumber || '';
      });
    } else {
      setClasses([]);
      setSubjects([]);
    }
    setCurriculumLoading(false);
  }, [selectedProductCode, selectedProduct]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!selectedProductCode) return;
    void syncCurriculumForProduct();
  }, [selectedProductCode, syncCurriculumForProduct]);

  useEffect(() => {
    if (!classNum || !chipSubjects.length) {
      setSubjectId('');
      return;
    }
    if (!chipSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(chipSubjects[0]?.id || '');
    }
  }, [classNum, chipSubjects, subjectId]);

  const goProducts = () => {
    setSelectedProductCode(null);
    setActiveTopic(null);
    setShowNewTopic(false);
    setQuery('');
  };

  const goTopics = () => {
    setActiveTopic(null);
    setShowNewTopic(false);
    setQuery('');
  };

  const openTopic = (topic: ActiveTopic) => {
    setActiveTopic(topic);
    setShowNewTopic(false);
    setQuery('');
  };

  const resolveSubjectId = useCallback(
    (classNumber: string, subjectName: string, fallbackRow?: AdminLearningPathRow): string => {
      const fromRow = fallbackRow ? pathRowSubjectId(fallbackRow) : '';
      if (fromRow) return fromRow;
      const plain = extractPlainSubjectName(subjectName).toLowerCase();
      const match = subjects.find((s) => {
        if (classNumber && String(s.classNumber || '') !== String(classNumber)) return false;
        return extractPlainSubjectName(s.name).toLowerCase() === plain;
      });
      return match?._id || '';
    },
    [subjects],
  );

  const openExistingTopic = (key: string) => {
    const group = topicGroups.find((t) => t.key === key);
    if (!group) return;
    const sample = group.items[0];
    const classNumber = String(sample?.classNumber || '');
    openTopic({
      key: group.key,
      label: group.label,
      classNumber,
      subjectId: resolveSubjectId(classNumber, group.label, sample),
      subtitle: group.subtitle,
    });
  };

  const openNewTopic = () => {
    const slot = subjectSlots.find((s) => s.subjectId === subjectId);
    if (!classNum || !subjectId || !slot) {
      setMsg(`Pick a ${classUnit} and subject first`);
      return;
    }
    const label = extractPlainSubjectName(slot.name);
    openTopic({
      key: topicKeyFromMeta(classNum, label),
      label,
      classNumber: classNum,
      subjectId,
      subtitle: `${levelBased ? 'Level' : 'Class'} ${classNum} · new topic`,
    });
  };

  const importToTopic = async (contentId: string) => {
    if (!selectedProductCode || !activeTopic?.subjectId) {
      setMsg('Topic subject is not set — open Products and sync curriculum first');
      return;
    }
    setImporting(true);
    const res = await assignContentToTopic(contentId, {
      productCode: selectedProductCode,
      subjectId: activeTopic.subjectId,
      classNumber: activeTopic.classNumber,
      catalogOrder: topicItems.length + 1,
    });
    setImporting(false);
    if (res.ok) {
      setMsg('Added to topic');
      await reloadItems();
    } else {
      setMsg(res.message || 'Could not import');
    }
  };

  const saveTopicOrder = async (orderedIds: string[]): Promise<boolean> => {
    setSavingOrder(true);
    const res = await reorderChannelContent(orderedIds);
    setSavingOrder(false);
    if (res.ok) {
      setMsg('Play order saved');
      await reloadItems();
      return true;
    }
    setMsg(res.message || 'Could not save order');
    return false;
  };

  const removeFromTopic = (id: string) => {
    Alert.alert('Remove from topic', 'Remove this item from the catalog entirely?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res = await deleteChannelContent(id);
            if (res.ok) {
              setMsg('Removed');
              await reloadItems();
            } else {
              setMsg(res.message || 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  const q = query.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!q) return productGroups;
    return productGroups.filter(
      (g) => g.label.toLowerCase().includes(q) || g.code.toLowerCase().includes(q),
    );
  }, [productGroups, q]);

  const filteredTopics = useMemo(() => {
    if (!q) return topicGroups;
    return topicGroups.filter(
      (t) => t.label.toLowerCase().includes(q) || t.subtitle.toLowerCase().includes(q),
    );
  }, [topicGroups, q]);

  const shellTitle = activeTopic
    ? activeTopic.label
    : selectedProductGroup
      ? selectedProductGroup.label
      : 'Learning paths';

  const shellSubtitle = activeTopic
    ? `${selectedProductGroup?.label || ''} · ${activeTopic.subtitle}`
    : selectedProductGroup
      ? `${selectedProductGroup.items.length} items · import from catalog & set play order`
      : `${catalogStats.total} items (${catalogStats.youtube} YouTube, ${catalogStats.ott} OTT)`;

  if (bootLoading) return <LoadingView label="Loading learning paths…" />;

  return (
    <SuperAdminPageShell
      title={shellTitle}
      subtitle={shellSubtitle}
      badge="Super Admin"
      logoSize="xl"
      scrollProps={activeTopic ? { scrollEnabled: true, nestedScrollEnabled: true } : undefined}
    >
      <View style={styles.wrap}>
        <SaMessage
          text={msg}
          type={msg.includes('fail') || msg.includes('Could not') || msg.includes('valid') ? 'error' : 'ok'}
        />

        {activeTopic && selectedProductGroup ? (
          <>
            <NavBack label={selectedProductGroup.label} onPress={goTopics} />
            <TopicPathContentEditor
              topicSubtitle={activeTopic.subtitle}
              items={topicItems}
              importCandidates={importCandidates}
              onReorder={saveTopicOrder}
              onImport={importToTopic}
              onRemove={removeFromTopic}
              onPreview={(item) => void openLearningPathItem(item)}
              importing={importing}
              savingOrder={savingOrder}
            />
          </>
        ) : selectedProductGroup ? (
          <>
            <NavBack label="All products" onPress={goProducts} />
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search topics…"
              placeholderTextColor={colors.textMuted}
            />

            {showNewTopic && !isUnassignedProduct ? (
              <SaPanel
                title="New topic"
                subtitle={`Choose ${classUnit} and subject — then add videos`}
              >
                {curriculumLoading || provisioning ? (
                  <ActivityIndicator color={colors.navy} style={styles.loader} />
                ) : (
                  <>
                    <ChipRow
                      items={dedupeChipItems(
                        classes.map((c) => ({
                          id: c.classNumber,
                          label:
                            c.label ||
                            (levelBased ? `Level ${c.classNumber}` : `Class ${c.classNumber}`),
                          key: `cls-${c.classNumber}`,
                        })),
                      )}
                      selected={classNum}
                      onSelect={setClassNum}
                    />
                    {chipSubjects.length ? (
                      <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
                    ) : (
                      <Text style={styles.hint}>
                        No subjects for this {classUnit}. Set up the product catalog first.
                      </Text>
                    )}
                    <SaButton label="Open topic" onPress={openNewTopic} />
                    <SaButton label="Cancel" variant="outline" onPress={() => setShowNewTopic(false)} />
                  </>
                )}
              </SaPanel>
            ) : !isUnassignedProduct ? (
              <SaButton label="Add topic" onPress={() => setShowNewTopic(true)} />
            ) : null}

            <SaPanel title={`Topics (${filteredTopics.length})`}>
              {!filteredTopics.length ? (
                <SaEmptyState
                  title="No topics yet"
                  description={`Tap "Add topic" to pick a ${classUnit} and subject, then assign videos.`}
                />
              ) : (
                filteredTopics.map((topic) => (
                  <Pressable
                    key={topic.key}
                    style={styles.cardRow}
                    onPress={() => openExistingTopic(topic.key)}
                  >
                    <View style={styles.cardIcon}>
                      <Ionicons name="folder-open-outline" size={22} color={colors.emerald} />
                    </View>
                    <View style={styles.cardBody}>
                      <Text style={styles.cardTitle}>{topic.label}</Text>
                      <Text style={styles.cardSub}>{topic.subtitle}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                  </Pressable>
                ))
              )}
            </SaPanel>
          </>
        ) : (
          <>
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search products…"
              placeholderTextColor={colors.textMuted}
            />
            <SaPanel title="Products" subtitle="Products with content appear first — YouTube + OTT from your catalog">
              {!filteredProducts.length ? (
                <SaEmptyState
                  title="No products"
                  description="Create a product in Products module, then return here to build paths."
                />
              ) : (
                filteredProducts.map((group) => (
                  <Pressable
                    key={group.code}
                    style={styles.cardRow}
                    onPress={() => {
                      setSelectedProductCode(group.code);
                      setQuery('');
                    }}
                  >
                    <View style={styles.cardIcon}>
                      <Ionicons name="layers-outline" size={22} color={colors.navy} />
                    </View>
                    <View style={styles.cardBody}>
                      <Text style={styles.cardTitle}>{group.label}</Text>
                      <Text style={styles.cardSub}>
                        {group.items.length
                          ? `${group.topicCount} topic${group.topicCount === 1 ? '' : 's'} · ${group.items.length} item${group.items.length === 1 ? '' : 's'}`
                          : 'No content yet'}
                        {group.isUnassigned ? ' · legacy rows without product code' : ''}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                  </Pressable>
                ))
              )}
            </SaPanel>
          </>
        )}
      </View>

      <LearningPathPreviewModal
        preview={preview}
        loading={previewLoading}
        onClose={closePreview}
      />
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xl,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: spacing.sm,
  },
  backLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.navy,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,168,107,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted },
  listRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 8,
  },
  listBody: { gap: 2 },
  listTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  listSub: { fontSize: 12, color: colors.textMuted },
  rowBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  loader: { marginVertical: spacing.md },
  hint: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.sm },
});
