import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LoadingView } from '@/src/components/LoadingView';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  SaEmptyState,
  SaPanel,
  SaSegmentTabs,
  SaCatalogRow,
} from '@/src/components/super-admin/premium-ui';
import {
  CURRICULUM_CONTENT_TYPES,
  getPreviewModeForItem,
  isPdfContent,
  pickerMimeForType,
  type CurriculumContentType,
} from '@/src/lib/content-preview';
import {
  getYouTubeEmbedUrl,
  isDocumentContent,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { resolveDraftPdfPreviewUrl } from '@/src/lib/pdf-draft-preview';
import { resolvePdfPreviewUrl, resolveMediaUrl } from '@/src/lib/media-url';
import {
  addLearningPathYoutube,
  createContent,
  deleteChannelContent,
  deleteContent,
  fetchChannelContent,
  fetchSubjectContent,
  updateContent,
  uploadContentFile,
  type ChannelContent,
} from '@/src/lib/super-admin/content';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductCatalogTags,
  getProductClassNumbers,
  hydrateProductsCache,
  isLevelBasedProduct,
  normalizeClassNumber,
  productLabel,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import {
  buildSubjectCurriculumSlots,
  catalogSubjectMatches,
  dedupeChipItems,
  extractPlainSubjectName,
} from '@/src/lib/super-admin/subject-slots';
import { colors, spacing } from '@/src/theme';
import { findProductByCode, sameProductCode } from '@/src/lib/super-admin/product-code';

type HubTab = 'curriculum' | 'learning';

type PreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | 'audio';
  url: string;
  openExternalUrl: string;
} | null;

function StepLabel({ n, label }: { n: number; label: string }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepBadgeText}>{n}</Text>
      </View>
      <Text style={styles.stepLabel}>{label}</Text>
    </View>
  );
}

function SubjectSlotChips({
  slots,
  selectedSubjectId,
  settingUpSubject,
  onSelect,
}: {
  slots: ReturnType<typeof buildSubjectCurriculumSlots>;
  selectedSubjectId: string;
  settingUpSubject: string | null;
  onSelect: (slot: ReturnType<typeof buildSubjectCurriculumSlots>[number]) => void;
}) {
  return (
    <View style={styles.chipRow}>
      {slots.map((slot) => {
        const active = !!selectedSubjectId && slot.provisioned && slot.subjectId === selectedSubjectId;
        const settingUp = settingUpSubject === slot.name;
        return (
          <Pressable
            key={slot.key}
            style={[
              styles.chip,
              active && styles.chipActive,
              !slot.provisioned && styles.chipPending,
              settingUp && styles.chipDisabled,
            ]}
            onPress={() => onSelect(slot)}
            disabled={!!settingUpSubject}
          >
            {settingUp ? (
              <ActivityIndicator size="small" color={colors.navy} style={styles.chipSpinner} />
            ) : null}
            <Text style={[styles.chipText, active && styles.chipTextActive, !slot.provisioned && styles.chipTextPending]}>
              {slot.name}
              {!slot.provisioned && !settingUp ? ' · tap to set up' : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SuperAdminContentStudioManager() {
  const [bootLoading, setBootLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [hubTab, setHubTab] = useState<HubTab>('curriculum');
  const [classes, setClasses] = useState<{ _id?: string; classNumber: string; label?: string }[]>([]);
  const [subjects, setSubjects] = useState<
    { _id: string; name: string; classNumber?: string; board?: string }[]
  >([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [curriculumLoading, setCurriculumLoading] = useState(false);
  const [contentLoading, setContentLoading] = useState(false);
  const subjectLoadSeq = useRef(0);
  const [settingUpSubject, setSettingUpSubject] = useState<string | null>(null);
  const [items, setItems] = useState<ChannelContent[]>([]);
  const [learningItems, setLearningItems] = useState<ChannelContent[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [preview, setPreview] = useState<PreviewState>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contentType, setContentType] = useState<CurriculumContentType>('TextBook');
  const [fileUrl, setFileUrl] = useState('');
  const [localDraftPdfUri, setLocalDraftPdfUri] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewContentId, setPreviewContentId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => findProductByCode(products, productCode),
    [products, productCode],
  );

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

  const classNums = selectedProduct ? getProductClassNumbers(selectedProduct) : [];
  const catalogSubjectCount = selectedProduct ? getProductCatalogTags(selectedProduct).length : 0;
  const levelBased = isLevelBasedProduct(selectedProduct);
  const classUnit = levelBased ? 'level' : 'class';

  const previewContent = useMemo(
    () => items.find((c) => c._id === previewContentId) || null,
    [items, previewContentId],
  );

  // A failed product read must not look like "no product lines" (HUI-096).
  const [productsError, setProductsError] = useState('');
  const loadBase = useCallback(async () => {
    setBootLoading(true);
    setProductsError('');
    try {
      // Cached products render instantly and let the curriculum fetch start
      // right away instead of waiting for the products round trip.
      const cached = await hydrateProductsCache();
      if (cached?.length) {
        setProducts(cached);
        setProductCode((prev) => prev || cached[0]?.code || '');
        setBootLoading(false);
      }
      const prods = await fetchProducts({ strict: true }).catch((err: unknown) => {
        setProductsError(loadErrorMessage(err, 'products'));
        return null;
      });
      if (prods?.length) {
        setProducts(prods);
        setProductCode((prev) => prev || prods[0]?.code || '');
      }
    } finally {
      setBootLoading(false);
    }
  }, []);

  const syncCurriculumForProduct = useCallback(async () => {
    if (!productCode || !selectedProduct) {
      setClasses([]);
      setSubjects([]);
      setCurriculumLoading(false);
      setProvisioning(false);
      return;
    }
    const classNumbers = getProductClassNumbers(selectedProduct);
    setCurriculumLoading(true);
    let data = await fetchProductCurriculum(productCode);

    const existingClassNums = new Set(
      (data?.classes || []).map((c) => normalizeClassNumber(String(c.classNumber))),
    );
    const needsProvision =
      classNumbers.length > 0 &&
      classNumbers.some((n) => !existingClassNums.has(normalizeClassNumber(n)));

    if (needsProvision) {
      setProvisioning(true);
      const result = await provisionProductCurriculum(productCode, { classNumbers });
      setProvisioning(false);
      if (!result.ok) {
        setMsg(result.message || 'Could not sync curriculum');
      } else {
        data = await fetchProductCurriculum(productCode);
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
  }, [productCode, selectedProduct]);

  const loadSubjectContent = useCallback(async () => {
    if (!subjectId) {
      setItems([]);
      setContentLoading(false);
      return;
    }
    const seq = ++subjectLoadSeq.current;
    setContentLoading(true);
    try {
      const rows = await fetchSubjectContent(subjectId);
      if (seq !== subjectLoadSeq.current) return;
      setItems(
        rows.filter((c) => !c.contentChannel || c.contentChannel === 'curriculum'),
      );
    } finally {
      if (seq === subjectLoadSeq.current) setContentLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!productCode || !products.length) return;
    void syncCurriculumForProduct();
  }, [productCode, products.length, syncCurriculumForProduct]);

  useEffect(() => {
    void loadSubjectContent();
  }, [loadSubjectContent]);

  useEffect(() => {
    if (hubTab !== 'learning' || !productCode) return;
    void fetchChannelContent('learning_path', productCode).then(({ rows }) => setLearningItems(rows));
  }, [hubTab, productCode]);

  useEffect(() => {
    if (!classNum || !subjectSlots.length) return;
    const provisioned = subjectSlots.filter((s) => s.provisioned && s.subjectId);
    const stillValid = provisioned.some((s) => s.subjectId === subjectId);
    if (!stillValid) {
      setSubjectId(provisioned[0]?.subjectId || '');
    }
  }, [classNum, subjectSlots, subjectId]);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setFileUrl('');
    setLocalDraftPdfUri(null);
    setContentType('TextBook');
    setEditingId(null);
  };

  const setPdfPreview = async (opts: {
    previewTitle: string;
    localUri?: string | null;
    serverFileUrl?: string;
    isDraft?: boolean;
  }) => {
    try {
      const url = await resolveDraftPdfPreviewUrl({
        localUri: opts.localUri,
        serverFileUrl: opts.serverFileUrl,
        title: opts.previewTitle || 'preview.pdf',
      });
      if (!url) {
        setMsg('Could not load PDF preview - file is ready; tap Preview after save if needed.');
        return;
      }
      let openExternalUrl = url;
      if (!opts.isDraft && opts.serverFileUrl) {
        try {
          openExternalUrl = await resolvePdfPreviewUrl(opts.serverFileUrl, opts.previewTitle);
        } catch {
          openExternalUrl = resolveMediaUrl(opts.serverFileUrl);
        }
      }
      setPreview({
        title: opts.previewTitle,
        mode: 'pdf',
        url,
        // Draft: same URL - avoids "Open file" using direct /uploads (downloads on Android).
        openExternalUrl,
      });
    } catch (err) {
      console.error('PDF preview failed:', err);
      setMsg(
        'File uploaded, but preview failed. Tap Save, then open the chapter to preview.',
      );
      setPreview(null);
    }
  };

  const openPreviewForItem = async (item: ChannelContent) => {
    const file = String(item.fileUrl || '').trim();
    if (!file) {
      setMsg('No file URL on this item');
      return;
    }
    setPreviewContentId(item._id);
    setPreviewLoading(true);
    setMsg('');
    const row = item as LearningPathItem;
    const mode = getPreviewModeForItem(row);
    if (!mode) {
      setPreviewLoading(false);
      setMsg('Preview not available for this type');
      return;
    }
    if (mode === 'audio') {
      setPreview({
        title: item.title || 'Audio',
        mode: 'audio',
        url: resolveMediaUrl(file),
        openExternalUrl: resolveMediaUrl(file),
      });
      setPreviewLoading(false);
      return;
    }
    if (mode === 'pdf') {
      const previewTitle = item.title || 'preview.pdf';
      const url = await resolvePdfPreviewUrl(file, previewTitle);
      setPreview({
        title: item.title || 'Chapter',
        mode: 'pdf',
        url,
        openExternalUrl: url,
      });
    } else if (mode === 'youtube') {
      setPreview({
        title: item.title || 'Video',
        mode: 'youtube',
        url: file,
        openExternalUrl: file,
      });
    } else {
      setPreview({
        title: item.title || 'Video',
        mode: 'video',
        url: resolveMediaUrl(file),
        openExternalUrl: resolveMediaUrl(file),
      });
    }
    setPreviewLoading(false);
  };

  useEffect(() => {
    if (!subjectId) {
      setPreview(null);
      setPreviewContentId(null);
      setEditingId(null);
      setTitle('');
      setDescription('');
      setFileUrl('');
      setLocalDraftPdfUri(null);
      setContentType('TextBook');
      return;
    }
    setEditingId(null);
    setTitle('');
    setDescription('');
    setFileUrl('');
    setLocalDraftPdfUri(null);
    setContentType('TextBook');
    setPreview(null);
    setPreviewContentId(null);
  }, [subjectId]);

  useEffect(() => {
    if (!items.length) {
      setPreviewContentId(null);
      return;
    }
    setPreviewContentId((prev) => {
      if (prev && items.some((c) => c._id === prev)) return prev;
      return items[0]._id;
    });
  }, [items]);

  useEffect(() => {
    if (!previewContentId) return;
    const row = items.find((c) => c._id === previewContentId);
    if (row) void openPreviewForItem(row);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- auto-preview first chapter like web
  }, [previewContentId, items.length]);

  const openDraftPreview = async () => {
    if (!fileUrl.trim()) {
      setMsg('Upload a file first');
      return;
    }
    if (!isPdfContent(fileUrl, contentType) && contentType !== 'Audio') {
      setMsg('Preview works for PDF and audio files');
      return;
    }
    if (isPdfContent(fileUrl, contentType)) {
      setPreviewLoading(true);
      await setPdfPreview({
        previewTitle: title || 'Draft',
        localUri: localDraftPdfUri,
        serverFileUrl: fileUrl,
        isDraft: true,
      });
      setPreviewLoading(false);
      return;
    }
    setPreview({
      title: title || 'Draft',
      mode: 'audio',
      url: resolveMediaUrl(fileUrl),
      openExternalUrl: resolveMediaUrl(fileUrl),
    });
  };

  const handleProductChange = (code: string) => {
    setProductCode(code);
    setClassNum('');
    setSubjectId('');
  };

  const handleClassChange = (nextClass: string) => {
    setClassNum(nextClass);
    setSubjectId('');
  };

  const handleSubjectClick = async (
    slot: ReturnType<typeof buildSubjectCurriculumSlots>[number],
  ) => {
    if (slot.provisioned && slot.subjectId) {
      setSubjectId(slot.subjectId);
      return;
    }
    if (!productCode || !classNum) return;
    setSettingUpSubject(slot.name);
    setMsg('');
    const result = await provisionProductCurriculum(productCode, {
      classNumbers: [classNum],
    });
    setSettingUpSubject(null);
    if (!result.ok) {
      setMsg(result.message || 'Could not set up subject');
      return;
    }
    const data = await fetchProductCurriculum(productCode);
    setClasses(data.classes);
    setSubjects(data.subjects);
    const row = data.subjects.find(
      (s) =>
        String(s.classNumber) === classNum &&
        catalogSubjectMatches(extractPlainSubjectName(s.name), slot.name),
    );
    if (row) {
      setSubjectId(row._id);
      setMsg(`${slot.name} is set up for ${levelBased ? 'Level' : 'Class'} ${classNum}.`);
    } else {
      setMsg(`Provision ${classUnit} ${classNum} first, then select ${slot.name} again.`);
    }
  };

  const pickAndUpload = async () => {
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: pickerMimeForType(contentType),
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    setSaving(true);
    setMsg('Uploading…');
    try {
      const up = await uploadContentFile(
        asset.uri,
        asset.name || 'file',
        asset.mimeType || (contentType === 'Audio' ? 'audio/mpeg' : 'application/pdf'),
        contentType,
        {
          onProgress: ({ totalBytes, sentBytes }) => {
            if (totalBytes > 0) {
              const pct = Math.min(100, Math.round((sentBytes / totalBytes) * 100));
              setMsg(`Uploading… ${pct}%`);
            }
          },
        },
      );
      if (!up.fileUrl) {
        setMsg(up.message || 'Upload failed');
        return;
      }
      setFileUrl(up.fileUrl);
      setLocalDraftPdfUri(asset.uri);
      setMsg('File ready - save to subject or tap Preview');
      if (isPdfContent(up.fileUrl, contentType)) {
        await setPdfPreview({
          previewTitle: title || 'Draft',
          localUri: asset.uri,
          serverFileUrl: up.fileUrl,
          isDraft: true,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (item: ChannelContent) => {
    setEditingId(item._id);
    setTitle(item.title || '');
    setDescription(String((item as { description?: string }).description || ''));
    setFileUrl(item.fileUrl || '');
    setLocalDraftPdfUri(null);
    const t = String(item.type || 'TextBook') as CurriculumContentType;
    setContentType(CURRICULUM_CONTENT_TYPES.includes(t) ? t : 'TextBook');
    setPreviewContentId(item._id);
    void openPreviewForItem(item);
  };

  const saveSubjectContent = async () => {
    if (!subjectId || !title.trim() || !fileUrl) {
      setMsg('Title, subject, and uploaded file required');
      return;
    }
    setSaving(true);
    const subjectRow = subjects.find((s) => s._id === subjectId);
    const payload = {
      title: title.trim(),
      description: description.trim(),
      fileUrl,
      classNumber: classNum,
    };
    const res = editingId
      ? await updateContent(editingId, payload)
      : await createContent({
          ...payload,
          type: contentType,
          subject: subjectId,
          productCode,
          contentChannel: 'curriculum',
          board: subjectRow?.board || productCode.toUpperCase(),
          date: new Date().toISOString().slice(0, 10),
        });
    setSaving(false);
    if (res.ok) {
      const keepPreview = editingId;
      resetForm();
      setMsg(editingId ? 'Chapter updated' : 'Saved to subject');
      await loadSubjectContent();
      if (keepPreview) setPreviewContentId(keepPreview);
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const saveLearningPath = async () => {
    if (!productCode || !subjectId || !classNum || !title.trim() || !youtubeUrl.trim()) {
      setMsg('Fill product, class, subject, title, and YouTube URL');
      return;
    }
    setSaving(true);
    const res = await addLearningPathYoutube({
      productCode,
      subjectId,
      classNumber: classNum,
      title: title.trim(),
      fileUrl: youtubeUrl.trim(),
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setYoutubeUrl('');
      setLearningItems((await fetchChannelContent('learning_path', productCode)).rows);
      setMsg('Learning path item added');
    } else {
      setMsg(res.message || 'Failed');
    }
  };

  const removeItem = (id: string, channel: 'subject' | 'learning') => {
    Alert.alert('Delete', 'Remove this item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res =
              channel === 'learning' ? await deleteChannelContent(id) : await deleteContent(id);
            if (res.ok) {
              if (previewContentId === id) {
                setPreviewContentId(null);
                setPreview(null);
              }
              if (editingId === id) resetForm();
              if (channel === 'learning') {
                setLearningItems((await fetchChannelContent('learning_path', productCode)).rows);
              } else {
                await loadSubjectContent();
              }
              setMsg('Deleted');
            } else {
              setMsg(res.message || 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  if (bootLoading) return <LoadingView label="Loading content studio…" />;

  const productChips = dedupeChipItems(
    products.map((p) => ({ id: p.code, label: p.name, key: `prod-${p.code}` })),
  );
  const classChips = dedupeChipItems(
    classes.map((c) => ({
      id: c.classNumber,
      label:
        c.label ||
        (levelBased ? `Level ${c.classNumber}` : `Class ${c.classNumber}`),
      key: `cls-${c.classNumber}`,
    })),
  );
  const filteredLearning = learningItems.filter(
    (i) => !productCode || sameProductCode(i.productCode, productCode),
  );
  const typeChips = dedupeChipItems(
    CURRICULUM_CONTENT_TYPES.map((t) => ({ id: t, label: t, key: `type-${t}` })),
  );
  const selectedSlot = subjectSlots.find((s) => s.subjectId === subjectId);
  const showYoutubePreview = preview?.mode === 'youtube';
  const showPreview =
    !showYoutubePreview &&
    ((previewContent?.fileUrl && isPdfContent(previewContent.fileUrl, previewContent.type)) ||
      (fileUrl && isPdfContent(fileUrl, contentType)) ||
      preview ||
      previewLoading);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

      <SaSegmentTabs
        tabs={[
          { id: 'curriculum', label: 'Curriculum', icon: 'book-outline' },
          { id: 'learning', label: 'Learning path', icon: 'logo-youtube' },
        ]}
        active={hubTab}
        onChange={(id) => setHubTab(id as HubTab)}
      />

      <SaPanel title="Product line" subtitle="Choose a product to upload curriculum">
        {productsError ? <LoadErrorView message={productsError} onRetry={() => void loadBase()} /> : null}
        <ChipRow items={productChips} selected={productCode} onSelect={handleProductChange} />
        {productCode && selectedProduct ? (
          curriculumLoading || provisioning ? (
            <Text style={styles.meta}>Syncing catalog…</Text>
          ) : (
            <Text style={styles.meta}>
              {classNums.length > 0 ? `${classNums.length} ${classUnit}${classNums.length === 1 ? '' : 's'}` : ''}
              {classNums.length > 0 && catalogSubjectCount > 0 ? ' · ' : ''}
              {catalogSubjectCount > 0 ? `${catalogSubjectCount} subjects` : ''}
            </Text>
          )
        ) : null}
      </SaPanel>

      {hubTab === 'curriculum' ? (
        <>
          {!productCode ? (
            <SaEmptyState
              title="Choose a product"
              description="Select a product line above to start uploading curriculum."
            />
          ) : (
            <>
              <SaPanel>
                <StepLabel
                  n={1}
                  label={levelBased ? 'Pick a level' : 'Pick a class'}
                />
                {curriculumLoading || provisioning ? (
                  <Text style={styles.meta}>Loading classes…</Text>
                ) : classChips.length === 0 ? (
                  <Text style={styles.meta}>
                    {classNums.length === 0
                      ? 'Add classes on the Products page first.'
                      : 'Save catalog on the Products page, then re-select this product.'}
                  </Text>
                ) : (
                  <ChipRow items={classChips} selected={classNum} onSelect={handleClassChange} />
                )}
              </SaPanel>

              {classNum ? (
                <SaPanel>
                  <StepLabel
                    n={2}
                    label={`Pick a subject · ${levelBased ? 'Level' : 'Class'} ${classNum}`}
                  />
                  {subjectSlots.length === 0 ? (
                    <Text style={styles.meta}>No subjects for this {classUnit} yet.</Text>
                  ) : (
                    <SubjectSlotChips
                      slots={subjectSlots}
                      selectedSubjectId={subjectId}
                      settingUpSubject={settingUpSubject}
                      onSelect={(slot) => void handleSubjectClick(slot)}
                    />
                  )}
                </SaPanel>
              ) : null}

              {subjectId ? (
                <>
                  <SaPanel
                    subtitle={`${selectedSlot?.name || productLabel(productCode, products)} · ${levelBased ? 'Level' : 'Class'} ${classNum}`}
                  >
                    <StepLabel n={3} label="Upload & preview" />
                    <ChipRow
                      items={typeChips}
                      selected={contentType}
                      onSelect={(id) => setContentType(id as CurriculumContentType)}
                    />
                    <SaField label="Title" value={title} onChangeText={setTitle} placeholder="Chapter 1" />
                    <SaField
                      label="Description (optional)"
                      value={description}
                      onChangeText={setDescription}
                      multiline
                    />
                    <SaButton
                      label="Pick & upload file"
                      onPress={() => void pickAndUpload()}
                      loading={saving}
                    />
                    {fileUrl ? <Text style={styles.fileOk}>✓ File ready to save</Text> : null}
                    <View style={styles.rowBtns}>
                      {fileUrl ? (
                        <SaButton
                          label="Preview draft"
                          variant="outline"
                          onPress={() => void openDraftPreview()}
                        />
                      ) : null}
                      <SaButton
                        label={editingId ? 'Save changes' : 'Add to curriculum'}
                        onPress={() => void saveSubjectContent()}
                        loading={saving}
                      />
                      {editingId ? (
                        <SaButton label="Cancel" variant="outline" onPress={resetForm} />
                      ) : null}
                    </View>

                    {contentLoading ? (
                      <ActivityIndicator color={colors.emerald} style={styles.metaLoader} />
                    ) : items.length > 0 ? (
                      <>
                        <SectionTitle>Chapters in this subject</SectionTitle>
                        {items.map((c) => (
                          <SaCatalogRow
                            key={c._id}
                            title={c.title || 'Untitled'}
                            subtitle={`${c.type}${isDocumentContent(c as LearningPathItem) ? ' · PDF' : ''}${
                              (c as LearningPathItem).superAdminUsername
                                ? ` · by ${(c as LearningPathItem).superAdminUsername}`
                                : ''
                            }`}
                            active={previewContentId === c._id}
                            actions={[
                              {
                                icon: 'eye-outline',
                                label: 'Preview',
                                onPress: () => void openPreviewForItem(c),
                              },
                              { icon: 'create-outline', label: 'Edit', onPress: () => startEdit(c) },
                              {
                                icon: 'trash-outline',
                                label: 'Delete',
                                onPress: () => removeItem(c._id, 'subject'),
                                danger: true,
                              },
                            ]}
                          />
                        ))}
                      </>
                    ) : (
                      <SaEmptyState
                        title="No chapters"
                        description="Upload a PDF, Excel, or audio file and add it to curriculum."
                      />
                    )}
                  </SaPanel>

                  {showPreview ? (
                    <SaPanel
                      title={previewContent?.title || title || 'Preview'}
                      subtitle={
                        previewContent
                          ? `${previewContent.type || contentType} · ${levelBased ? 'Level' : 'Class'} ${classNum}`
                          : 'Unsaved draft'
                      }
                    >
                      {previewLoading ? (
                        <Text style={styles.meta}>Loading preview…</Text>
                      ) : (
                        <InlineContentPreview
                          title={preview?.title || ''}
                          mode={preview?.mode ?? null}
                          url={preview?.url ?? null}
                          openExternalUrl={preview?.openExternalUrl}
                          onClose={() => {
                            setPreview(null);
                            if (!editingId) setPreviewContentId(null);
                          }}
                        />
                      )}
                    </SaPanel>
                  ) : null}
                </>
              ) : classNum ? (
                <SaEmptyState
                  title="Select a subject"
                  description="Choose a subject above to upload and preview content."
                />
              ) : null}
            </>
          )}
        </>
      ) : null}

      {hubTab === 'learning' ? (
        <>
          {showYoutubePreview && preview ? (
            <LearningPathPreviewModal
              preview={{
                title: preview.title,
                mode: 'youtube',
                url: preview.url,
                openExternalUrl: preview.openExternalUrl,
              }}
              loading={previewLoading}
              landscapePending
              onClose={() => {
                setPreview(null);
                setPreviewContentId(null);
              }}
            />
          ) : null}
          {classChips.length && chipSubjects.length ? (
            <SaPanel title={levelBased ? 'Level & subject' : 'Class & subject'}>
              <ChipRow items={classChips} selected={classNum} onSelect={handleClassChange} />
              <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
            </SaPanel>
          ) : null}
          <SaPanel title="YouTube learning path">
            <SaField label="Title" value={title} onChangeText={setTitle} />
            <SaField label="YouTube URL" value={youtubeUrl} onChangeText={setYoutubeUrl} />
            <SaButton label="Add learning path" onPress={() => void saveLearningPath()} loading={saving} />
          </SaPanel>
          <SaPanel title={`Learning path (${filteredLearning.length})`}>
            {filteredLearning.map((c) => (
              <SaCatalogRow
                key={c._id}
                title={c.title || 'Untitled'}
                subtitle={`Class ${c.classNumber} · YouTube`}
                active={previewContentId === c._id}
                actions={[
                  {
                    icon: 'logo-youtube',
                    label: 'Preview',
                    onPress: () => void openPreviewForItem(c),
                  },
                  {
                    icon: 'trash-outline',
                    label: 'Delete',
                    onPress: () => removeItem(c._id, 'learning'),
                    danger: true,
                  },
                ]}
              />
            ))}
          </SaPanel>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  wrap: { paddingBottom: spacing.xl },
  meta: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.sm },
  metaLoader: { marginVertical: spacing.md },
  fileOk: { color: colors.emerald, fontWeight: '700', marginBottom: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: spacing.sm },
  stepBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  stepLabel: { fontSize: 14, fontWeight: '600', color: colors.navy },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipPending: { backgroundColor: '#fffbeb', borderColor: '#fcd34d' },
  chipDisabled: { opacity: 0.6 },
  chipSpinner: { marginRight: 6 },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.white },
  chipTextPending: { color: '#92400e' },
  listRow: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  listRowActive: {
    backgroundColor: colors.surfaceMint,
    marginHorizontal: -8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  listTitle: { fontWeight: '700', color: colors.navy },
  listSub: { fontSize: 11, color: colors.textMuted, marginBottom: 6 },
  rowBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
});
