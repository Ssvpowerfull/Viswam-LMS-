import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LoadingView } from '@/src/components/LoadingView';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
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
} from '@/src/components/super-admin/premium-ui';
import {
  CONTENT_STUDIO_TYPES,
  getPreviewModeForItem,
  isPdfContent,
  pickerMimeForType,
  type ContentStudioType,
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
  getProductClassNumbers,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import { buildSubjectSlots, dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, spacing } from '@/src/theme';

type HubTab = 'curriculum' | 'uploads' | 'learning';

type PreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video';
  url: string;
  openExternalUrl: string;
} | null;

export function SuperAdminContentStudioManager() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [hubTab, setHubTab] = useState<HubTab>('uploads');
  const [classes, setClasses] = useState<{ classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [items, setItems] = useState<ChannelContent[]>([]);
  const [learningItems, setLearningItems] = useState<ChannelContent[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [preview, setPreview] = useState<PreviewState>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [contentType, setContentType] = useState<ContentStudioType>('TextBook');
  const [fileUrl, setFileUrl] = useState('');
  const [localDraftPdfUri, setLocalDraftPdfUri] = useState<string | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewContentId, setPreviewContentId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode),
    [products, productCode],
  );

  const subjectSlots = useMemo(
    () => buildSubjectSlots(selectedProduct ?? null, classNum, subjects),
    [selectedProduct, classNum, subjects],
  );

  const chipSubjects = useMemo(
    () => dedupeChipItems(subjectSlots.map((s) => ({ id: s.id, label: s.label, key: s.key }))),
    [subjectSlots],
  );

  const previewContent = useMemo(
    () => items.find((c) => c._id === previewContentId) || null,
    [items, previewContentId],
  );

  const loadBase = useCallback(async () => {
    setLoading(true);
    const prods = await fetchProducts();
    setProducts(prods);
    if (prods.length && !productCode) setProductCode(prods[0].code);
    setLearningItems(await fetchChannelContent('learning_path'));
    setLoading(false);
  }, [productCode]);

  const syncCurriculum = useCallback(async () => {
    if (!productCode || !selectedProduct) return;
    const data = await fetchProductCurriculum(productCode);
    setClasses(data.classes.map((c) => ({ classNumber: c.classNumber })));
    setSubjects(data.subjects);
    if (!classNum && data.classes[0]) setClassNum(data.classes[0].classNumber);
  }, [productCode, selectedProduct, classNum]);

  const loadSubjectContent = useCallback(async () => {
    if (!subjectId) {
      setItems([]);
      return;
    }
    setItems(await fetchSubjectContent(subjectId));
  }, [subjectId]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void syncCurriculum();
  }, [syncCurriculum]);

  useEffect(() => {
    void loadSubjectContent();
  }, [loadSubjectContent]);

  useEffect(() => {
    if (chipSubjects.length) setSubjectId(chipSubjects[0].id);
  }, [chipSubjects.length, classNum, productCode]);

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
    const url = await resolveDraftPdfPreviewUrl({
      localUri: opts.localUri,
      serverFileUrl: opts.serverFileUrl,
      title: opts.previewTitle || 'preview.pdf',
    });
    if (!url) {
      setMsg('Could not load PDF preview');
      return;
    }
    setPreview({
      title: opts.previewTitle,
      mode: 'pdf',
      url,
      // Draft: same URL — avoids "Open file" using direct /uploads (downloads on Android).
      openExternalUrl: opts.isDraft ? url : await resolvePdfPreviewUrl(opts.serverFileUrl || '', opts.previewTitle),
    });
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
      const embed = getYouTubeEmbedUrl(file);
      setPreview({
        title: item.title || 'Video',
        mode: 'youtube',
        url: embed || file,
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

  const openDraftPreview = async () => {
    if (!fileUrl.trim()) {
      setMsg('Upload a file first');
      return;
    }
    if (!isPdfContent(fileUrl, contentType) && contentType !== 'Video' && contentType !== 'Audio') {
      setMsg('Preview works for PDF and media files');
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
      mode: contentType === 'Audio' ? 'video' : 'video',
      url: resolveMediaUrl(fileUrl),
      openExternalUrl: resolveMediaUrl(fileUrl),
    });
  };

  const runProvision = async () => {
    if (!productCode || !selectedProduct) return;
    setProvisioning(true);
    setMsg('');
    const classNums = getProductClassNumbers(selectedProduct);
    const ok = await provisionProductCurriculum(productCode, { classNumbers: classNums });
    setProvisioning(false);
    if (ok) {
      setMsg('Curriculum classes & subjects provisioned');
      await syncCurriculum();
    } else {
      setMsg('Provision failed — check product catalog');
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
        asset.mimeType ||
          (contentType === 'Video'
            ? 'video/mp4'
            : contentType === 'Audio'
              ? 'audio/mpeg'
              : 'application/pdf'),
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
      setMsg('File ready — save to subject or tap Preview');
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
    const t = String(item.type || 'TextBook') as ContentStudioType;
    setContentType(CONTENT_STUDIO_TYPES.includes(t) ? t : 'TextBook');
    setPreviewContentId(item._id);
    void openPreviewForItem(item);
  };

  const saveSubjectContent = async () => {
    if (!subjectId || !title.trim() || !fileUrl) {
      setMsg('Title, subject, and uploaded file required');
      return;
    }
    setSaving(true);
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
          board: productCode.toUpperCase(),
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
      setLearningItems(await fetchChannelContent('learning_path', productCode));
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
                setLearningItems(await fetchChannelContent('learning_path', productCode));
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

  if (loading) return <LoadingView label="Loading content studio…" />;

  const productChips = dedupeChipItems(
    products.map((p) => ({ id: p.code, label: p.name, key: `prod-${p.code}` })),
  );
  const classChips = dedupeChipItems(
    classes.map((c) => ({
      id: c.classNumber,
      label: `Class ${c.classNumber}`,
      key: `cls-${c.classNumber}`,
    })),
  );
  const filteredLearning = learningItems.filter(
    (i) => !productCode || i.productCode === productCode,
  );
  const typeChips = dedupeChipItems(
    CONTENT_STUDIO_TYPES.map((t) => ({ id: t, label: t, key: `type-${t}` })),
  );

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

      <SaSegmentTabs
        tabs={[
          { id: 'curriculum', label: 'Curriculum', icon: 'book-outline' },
          { id: 'uploads', label: 'Upload & preview', icon: 'cloud-upload-outline' },
          { id: 'learning', label: 'Learning paths', icon: 'logo-youtube' },
        ]}
        active={hubTab}
        onChange={(id) => setHubTab(id as HubTab)}
      />

      <SaPanel title="Product" subtitle="Select product for curriculum & content">
        <ChipRow items={productChips} selected={productCode} onSelect={setProductCode} />
      </SaPanel>

      {hubTab === 'curriculum' ? (
        <SaPanel
          title="Curriculum setup"
          subtitle="Provision classes and subjects from the product catalog (same as web)"
        >
          <Text style={styles.meta}>
            {classes.length} classes · {subjects.length} subject rows
          </Text>
          <SaButton
            label={provisioning ? 'Provisioning…' : 'Provision curriculum'}
            onPress={() => void runProvision()}
            loading={provisioning}
          />
          {classChips.length ? (
            <>
              <SectionTitle>Classes</SectionTitle>
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
            </>
          ) : (
            <SaEmptyState
              title="No curriculum yet"
              description="Tap Provision curriculum to create classes and subjects for this product."
            />
          )}
        </SaPanel>
      ) : null}

      {hubTab === 'uploads' ? (
        <>
          {classChips.length ? (
            <SaPanel title="Class & subject">
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
              {chipSubjects.length ? (
                <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
              ) : (
                <SaEmptyState
                  title="No linked subjects"
                  description="Provision curriculum first, then pick a class."
                />
              )}
            </SaPanel>
          ) : null}

          <SaPanel
            title={editingId ? 'Edit chapter' : 'Add chapter'}
            subtitle="TextBook, Workbook, Material, Audio, or Video — same types as web"
          >
            <ChipRow
              items={typeChips}
              selected={contentType}
              onSelect={(id) => setContentType(id as ContentStudioType)}
            />
            <SaField label="Title" value={title} onChangeText={setTitle} />
            <SaField
              label="Description"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            <SaButton label="Pick & upload file" onPress={() => void pickAndUpload()} loading={saving} />
            {fileUrl ? <Text style={styles.fileOk}>✓ File uploaded</Text> : null}
            <View style={styles.rowBtns}>
              {fileUrl ? (
                <SaButton
                  label="Preview"
                  variant="outline"
                  onPress={() => void openDraftPreview()}
                />
              ) : null}
              <SaButton
                label={editingId ? 'Update chapter' : 'Add to curriculum'}
                onPress={() => void saveSubjectContent()}
                loading={saving}
              />
              {editingId ? (
                <SaButton label="Cancel edit" variant="outline" onPress={resetForm} />
              ) : null}
            </View>
          </SaPanel>

          {(preview || previewLoading) && (
            <SaPanel
              title={previewContent?.title || title || 'Preview'}
              subtitle={
                previewContent
                  ? `${previewContent.type || contentType} · Class ${classNum}`
                  : 'Draft preview'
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
                    setPreviewContentId(null);
                  }}
                />
              )}
            </SaPanel>
          )}

          <SaPanel title={`Chapters (${items.length})`}>
            {items.map((c) => (
              <View
                key={c._id}
                style={[
                  styles.listRow,
                  previewContentId === c._id && styles.listRowActive,
                ]}
              >
                <Text style={styles.listTitle}>{c.title || 'Untitled'}</Text>
                <Text style={styles.listSub}>
                  {c.type}
                  {isDocumentContent(c as LearningPathItem) ? ' · PDF' : ''}
                </Text>
                <View style={styles.rowBtns}>
                  <SaButton
                    label="Preview"
                    variant="outline"
                    onPress={() => void openPreviewForItem(c)}
                  />
                  <SaButton label="Edit" variant="outline" onPress={() => startEdit(c)} />
                  <SaButton
                    label="Delete"
                    variant="danger"
                    onPress={() => removeItem(c._id, 'subject')}
                  />
                </View>
              </View>
            ))}
            {!items.length ? (
              <SaEmptyState title="No chapters" description="Upload PDFs or media for this subject." />
            ) : null}
          </SaPanel>
        </>
      ) : null}

      {hubTab === 'learning' ? (
        <>
          {classChips.length && chipSubjects.length ? (
            <SaPanel title="Class & subject">
              <ChipRow items={classChips} selected={classNum} onSelect={setClassNum} />
              <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
            </SaPanel>
          ) : null}
          <SaPanel title="YouTube learning path">
            <SaField label="Title" value={title} onChangeText={setTitle} />
            <SaField label="YouTube URL" value={youtubeUrl} onChangeText={setYoutubeUrl} />
            <SaButton label="Add learning path" onPress={() => void saveLearningPath()} loading={saving} />
          </SaPanel>
          <SaPanel title={`Learning paths (${filteredLearning.length})`}>
            {filteredLearning.map((c) => (
              <View key={c._id} style={styles.listRow}>
                <Text style={styles.listTitle}>{c.title || 'Untitled'}</Text>
                <Text style={styles.listSub}>Class {c.classNumber}</Text>
                <View style={styles.rowBtns}>
                  <SaButton
                    label="Preview"
                    variant="outline"
                    onPress={() => void openPreviewForItem(c)}
                  />
                  <SaButton label="Delete" variant="danger" onPress={() => removeItem(c._id, 'learning')} />
                </View>
              </View>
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
  fileOk: { color: colors.emerald, fontWeight: '700', marginBottom: 8 },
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
