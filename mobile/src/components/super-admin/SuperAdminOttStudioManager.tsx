import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { OttCatalogPreviewModal } from '@/src/components/super-admin/OttCatalogPreviewModal';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { LoadingView } from '@/src/components/LoadingView';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
import {
  classFilterValuesMatch,
  extractPlainSubjectName,
  resolveCatalogSubjectName,
  subjectNameMatchesFilter,
  uniqueCatalogSubjectFilterLabels,
} from '@/src/lib/subject-names';
import { getYouTubeEmbedUrl } from '@/src/lib/learning-path-content';
import {
  isBunnyStreamEmbedUrl,
  resolveMediaUrl,
  resolveMobileVideoPlaybackUrl,
} from '@/src/lib/media-url';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import {
  createChannelContent,
  deleteChannelContent,
  updateChannelContent,
  fetchChannelContent,
  fetchOttCatalogPreview,
  getOttCatalogMediaSource,
  hasOttCatalogPlayableSource,
  uploadContentFile,
  type ChannelContent,
  type OttCatalogPreviewPayload,
} from '@/src/lib/super-admin/content';
import {
  fetchProductCurriculum,
  fetchProducts,
  getProductClassNumbers,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import { buildSubjectSlots, dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { OTT_MAX_QUALITY_OPTIONS } from '@/src/lib/school-form-options';
import { SaPanel, SaCatalogRow, SaLinkTile } from '@/src/components/super-admin/premium-ui';
import { colors, spacing } from '@/src/theme';
import { findProductByCode, mergeListOnRefresh, sameProductCode } from '@/src/lib/super-admin/product-code';
import { formatDataSize } from '@/src/lib/super-admin/school-ott-analytics';

export function SuperAdminOttStudioManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [videos, setVideos] = useState<ChannelContent[]>([]);
  const [classes, setClasses] = useState<{ classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [chapter, setChapter] = useState('');
  const [title, setTitle] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [maxStreamQuality, setMaxStreamQuality] = useState('720p');
  const [catalogClassFilter, setCatalogClassFilter] = useState('all');
  const [catalogSubjectFilter, setCatalogSubjectFilter] = useState('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMode, setPreviewMode] = useState<'video' | 'youtube' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [localPreviewUri, setLocalPreviewUri] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [streamPreview, setStreamPreview] = useState<OttCatalogPreviewPayload | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [editingChapter, setEditingChapter] = useState('');
  const [editingTitle, setEditingTitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  const previewShellVisible = previewOpen || !!streamPreview;

  const selectedProduct = useMemo(
    () => findProductByCode(products, productCode),
    [products, productCode],
  );

  const handleProductChange = (code: string) => {
    setProductCode(code);
    setClassNum('');
    setSubjectId('');
    setCatalogClassFilter('all');
    setCatalogSubjectFilter('all');
    setCatalogSearch('');
  };

  const chipSubjects = useMemo(
    () =>
      dedupeChipItems(
        buildSubjectSlots(selectedProduct ?? null, classNum, subjects).map((s) => ({
          id: s.id,
          label: s.label,
          key: s.key,
        })),
      ),
    [selectedProduct, classNum, subjects],
  );

  const refreshVideos = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (!silent) setRefreshingCatalog(true);
    try {
      const rows = await fetchChannelContent('ott');
      setVideos((prev) => mergeListOnRefresh(prev, rows, silent));
    } catch {
      setMsg('Could not refresh catalog — check connection and try again');
    } finally {
      setRefreshingCatalog(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const prods = await fetchProducts();
      setProducts(prods);
      setProductCode((prev) => prev || prods[0]?.code || '');
      await refreshVideos({ silent: true });
    } finally {
      setLoading(false);
    }
  }, [refreshVideos]);

  const syncCurriculum = useCallback(async () => {
    if (!productCode || !selectedProduct) return;
    const classNums = getProductClassNumbers(selectedProduct);
    if (classNums.length) {
      await provisionProductCurriculum(productCode, { classNumbers: classNums });
    }
    const data = await fetchProductCurriculum(productCode);
    setClasses(data.classes.map((c) => ({ classNumber: c.classNumber })));
    setSubjects(data.subjects);
  }, [productCode, selectedProduct]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void syncCurriculum();
  }, [syncCurriculum]);

  useEffect(() => {
    if (chipSubjects.length) setSubjectId(chipSubjects[0].id);
  }, [chipSubjects.length, classNum, productCode]);

  useEffect(() => {
    setCatalogSubjectFilter('all');
  }, [catalogClassFilter, productCode]);

  const catalogClassChips = useMemo(() => {
    const nums = new Set<string>();
    videos.forEach((v) => {
      if (productCode && !sameProductCode(v.productCode, productCode)) return;
      if (v.classNumber != null && v.classNumber !== '') nums.add(String(v.classNumber));
    });
    return ['all', ...[...nums].sort((a, b) => parseInt(a, 10) - parseInt(b, 10))];
  }, [videos, productCode]);

  const catalogSubjectNames = useMemo(() => {
    const rawNames: string[] = [];
    videos.forEach((v) => {
      if (productCode && !sameProductCode(v.productCode, productCode)) return;
      if (
        catalogClassFilter !== 'all' &&
        !classFilterValuesMatch(String(v.classNumber || ''), catalogClassFilter)
      ) {
        return;
      }
      const n = extractPlainSubjectName(resolveCatalogSubjectName(v));
      if (n) rawNames.push(n);
    });
    return uniqueCatalogSubjectFilterLabels(rawNames);
  }, [videos, productCode, catalogClassFilter]);

  const filtered = useMemo(() => {
    const term = catalogSearch.trim().toLowerCase();
    const rows = videos.filter((v) => {
      if (productCode && !sameProductCode(v.productCode, productCode)) return false;
      if (
        catalogClassFilter !== 'all' &&
        !classFilterValuesMatch(String(v.classNumber || ''), catalogClassFilter)
      ) {
        return false;
      }
      if (catalogSubjectFilter !== 'all') {
        if (!subjectNameMatchesFilter(resolveCatalogSubjectName(v), catalogSubjectFilter)) {
          return false;
        }
      }
      if (term) {
        const haystack = [
          v.title,
          v.chapter,
          resolveCatalogSubjectName(v),
          v.classNumber != null ? `class ${v.classNumber}` : '',
          v.productCode,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
    return sortByCatalogOrder(rows);
  }, [videos, productCode, catalogClassFilter, catalogSubjectFilter, catalogSearch]);

  const closePreview = () => {
    setPreviewOpen(false);
    setPreviewTitle('');
    setPreviewMode(null);
    setPreviewUrl(null);
    setPreviewId(null);
    setPreviewLoading(false);
    setStreamPreview(null);
    setPreviewError(null);
  };

  const beginVideoPreview = async (
    file: string,
    previewTitleText: string,
    options?: {
      localUri?: string | null;
      contentId?: string | null;
      alreadyOpen?: boolean;
    },
  ) => {
    const resolved = resolveMediaUrl(file);
    const yt = getYouTubeEmbedUrl(resolved);
    if (yt) {
      setPreviewTitle(previewTitleText);
      setPreviewMode('youtube');
      setPreviewUrl(yt);
      setPreviewId(options?.contentId ?? null);
      setPreviewOpen(true);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }
    if (isBunnyStreamEmbedUrl(resolved)) {
      setPreviewTitle(previewTitleText);
      setPreviewMode('youtube');
      setPreviewUrl(resolved);
      setPreviewId(options?.contentId ?? null);
      setPreviewOpen(true);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }
    if (file.includes('youtube') || file.includes('youtu.be')) {
      const text = 'OTT catalog uses uploaded files — YouTube links cannot be previewed here';
      setMsg(text);
      setPreviewError(text);
      setPreviewLoading(false);
      return;
    }
    setPreviewTitle(previewTitleText);
    setPreviewMode('video');
    setPreviewId(options?.contentId ?? null);
    if (!options?.alreadyOpen) {
      setPreviewOpen(true);
    }
    setPreviewLoading(true);
    setPreviewUrl(null);
    try {
      const playable = await resolveMobileVideoPlaybackUrl(
        file,
        previewTitleText,
        options?.localUri,
      );
      if (!playable) {
        setPreviewError('Could not load video preview URL');
        return;
      }
      setPreviewUrl(playable);
      setPreviewError(null);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Video preview failed';
      setPreviewError(detail);
    } finally {
      setPreviewLoading(false);
    }
  };

  const openVideoPreview = async (item: ChannelContent) => {
    setMsg('');
    setStreamPreview(null);
    setPreviewError(null);
    setPreviewTitle(item.title || 'Video');
    setPreviewId(item._id);
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewUrl(null);
    setPreviewMode(null);

    const localSource = getOttCatalogMediaSource(item);
    const hasStream = Boolean(item.streamVideoId?.trim());

    try {
      if (hasStream) {
        const api = await fetchOttCatalogPreview(item._id);
        if (api.ok && api.data?.mode === 'stream' && api.data.playbackUrl) {
          setPreviewLoading(false);
          setStreamPreview(api.data);
          return;
        }
        if (api.ok && api.data?.mode === 'file' && api.data.playbackSource) {
          await beginVideoPreview(api.data.playbackSource, item.title || 'Video', {
            contentId: item._id,
            alreadyOpen: true,
          });
          return;
        }
      }

      if (!localSource) {
        setPreviewError(
          hasStream
            ? 'Stream preview is unavailable. Deploy the latest backend, or re-upload this video.'
            : 'No video file for this item',
        );
        setPreviewLoading(false);
        return;
      }

      await beginVideoPreview(localSource, item.title || 'Video', {
        contentId: item._id,
        alreadyOpen: true,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Video preview failed';
      setPreviewError(detail);
      setPreviewLoading(false);
    }
  };

  const pickVideo = async () => {
    const pick = await DocumentPicker.getDocumentAsync({
      // Avoid copying multi-GB files into cache before upload (major cause of slow/failed uploads).
      copyToCacheDirectory: Platform.OS === 'ios',
      type: 'video/*',
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    const sizeLabel = asset.size ? formatDataSize(asset.size) : '';
    setSaving(true);
    setMsg(
      sizeLabel
        ? `Preparing upload (${sizeLabel})… keep app open on Wi‑Fi`
        : 'Preparing upload… keep app open on Wi‑Fi',
    );
    try {
      const up = await uploadContentFile(
        asset.uri,
        asset.name || 'video.mp4',
        asset.mimeType || 'video/mp4',
        'Video',
        {
          onProgress: ({ totalBytes, sentBytes }) => {
            if (totalBytes > 0) {
              const pct = Math.min(100, Math.round((sentBytes / totalBytes) * 100));
              setMsg(`Uploading video… ${pct}%`);
            } else if (sentBytes > 0) {
              setMsg(`Uploading video… ${formatDataSize(sentBytes)} sent`);
            }
          },
        },
      );
      if (up.fileUrl) {
        setFileUrl(up.fileUrl);
        setFileSize(asset.size || 0);
        setLocalPreviewUri(asset.uri);
        closePreview();
        setMsg('Video uploaded — tap View uploaded video to preview, then Save to catalog');
      } else {
        setMsg(up.message || 'Upload failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const saveVideo = async () => {
    if (!productCode || !subjectId || !classNum || !title.trim() || !fileUrl) {
      setMsg('Upload video and fill title, class, subject');
      return;
    }
    const lower = fileUrl.toLowerCase();
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
      setMsg('OTT requires uploaded files, not YouTube links');
      return;
    }
    setSaving(true);
    const res = await createChannelContent({
      contentChannel: 'ott',
      productCode,
      subjectId,
      classNumber: classNum,
      chapter: chapter.trim(),
      title: title.trim(),
      fileUrl,
      size: fileSize,
      maxStreamQuality,
    });
    setSaving(false);
    if (res.ok) {
      setChapter('');
      setTitle('');
      setFileUrl('');
      setFileSize(0);
      setLocalPreviewUri(null);
      closePreview();
      await refreshVideos({ silent: true });
      setMsg('Added to OTT catalog — streaming setup continues in background');
    } else {
      setMsg(res.message || 'Save failed');
    }
  };

  const startEditVideo = (video: ChannelContent) => {
    setEditingVideoId(video._id);
    setEditingChapter(String(video.chapter || '').trim());
    setEditingTitle(video.title || '');
  };

  const cancelEditVideo = () => {
    setEditingVideoId(null);
    setEditingChapter('');
    setEditingTitle('');
  };

  const saveVideoTitle = async () => {
    if (!editingVideoId) return;
    const nextTitle = editingTitle.trim();
    if (!nextTitle) {
      setMsg('Video title is required');
      return;
    }
    setSavingTitle(true);
    const res = await updateChannelContent(editingVideoId, {
      title: nextTitle,
      chapter: editingChapter.trim(),
    });
    setSavingTitle(false);
    if (res.ok) {
      cancelEditVideo();
      await refreshVideos({ silent: true });
      setMsg('Video name updated');
    } else {
      setMsg(res.message || 'Could not update title');
    }
  };

  const removeVideo = (id: string) => {
    Alert.alert('Delete video', 'Remove from OTT catalog?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const res = await deleteChannelContent(id);
            if (res.ok) {
              await refreshVideos({ silent: true });
              setMsg('Deleted');
            } else {
              setMsg(res.message || 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading OTT studio…" />;

  return (
    <View style={styles.wrap}>
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />
      <SaLinkTile
        title="OTT school access"
        subtitle="Hide classes & videos per school"
        icon="shield-outline"
        onPress={() => router.push('/super-admin/ott-access')}
      />

      {products.length ? (
        <>
          <Text style={styles.miniLabel}>Product filter</Text>
          <ChipRow
            items={products.map((p) => ({ id: p.code, label: p.name }))}
            selected={productCode}
            onSelect={handleProductChange}
          />
        </>
      ) : null}

      <SaPanel title="Upload OTT video" subtitle="Uploaded files only (not YouTube)">
        {classes.length ? (
          <ChipRow
            items={classes.map((c) => ({ id: c.classNumber, label: `Class ${c.classNumber}` }))}
            selected={classNum}
            onSelect={setClassNum}
          />
        ) : null}
        {chipSubjects.length ? (
          <ChipRow items={chipSubjects} selected={subjectId} onSelect={setSubjectId} />
        ) : null}
        <SaField
          label="Chapter name"
          value={chapter}
          onChangeText={setChapter}
          placeholder="e.g. Chapter 1 — Introduction"
        />
        <SaField label="Video title" value={title} onChangeText={setTitle} />
        <Text style={styles.miniLabel}>Max quality</Text>
        <ChipRow
          items={OTT_MAX_QUALITY_OPTIONS.map((q) => ({ id: q, label: q }))}
          selected={maxStreamQuality}
          onSelect={setMaxStreamQuality}
        />
        <SaButton label="Pick & upload video" onPress={() => void pickVideo()} loading={saving} />
        {fileUrl ? (
          <SaButton
            label="View uploaded video"
            variant="outline"
            onPress={() => {
              void beginVideoPreview(fileUrl, title.trim() || 'Uploaded video', {
                localUri: localPreviewUri,
              });
            }}
          />
        ) : null}
        <SaButton label="Save to OTT catalog" onPress={() => void saveVideo()} loading={saving} />
      </SaPanel>

      <SectionTitle>Catalog ({filtered.length}{refreshingCatalog ? ' · updating…' : ''})</SectionTitle>
      <SaField
        label="Search catalog"
        value={catalogSearch}
        onChangeText={setCatalogSearch}
        placeholder="Title, subject, class…"
      />
      {catalogClassChips.length > 1 ? (
        <>
          <Text style={styles.miniLabel}>Filter by class</Text>
          <ChipRow
            items={catalogClassChips.map((c) => ({
              id: c,
              label: c === 'all' ? 'All classes' : `Class ${c}`,
            }))}
            selected={catalogClassFilter}
            onSelect={setCatalogClassFilter}
          />
        </>
      ) : null}
      {catalogSubjectNames.length > 0 ? (
        <OttFilterDropdown
          label="Filter by subject"
          value={catalogSubjectFilter}
          options={[
            { value: 'all', label: 'All subjects' },
            ...catalogSubjectNames.map((n) => ({ value: n, label: n })),
          ]}
          onChange={setCatalogSubjectFilter}
        />
      ) : null}
      {filtered.map((v) =>
        editingVideoId === v._id ? (
          <View key={v._id} style={styles.editBlock}>
            <SaField
              label="Chapter name"
              value={editingChapter}
              onChangeText={setEditingChapter}
              placeholder="e.g. Chapter 1 — Introduction"
            />
            <SaField label="Video title" value={editingTitle} onChangeText={setEditingTitle} />
            <View style={styles.rowActions}>
              <SaButton
                label="Save name"
                onPress={() => void saveVideoTitle()}
                loading={savingTitle}
              />
              <SaButton
                label="Cancel"
                variant="outline"
                onPress={cancelEditVideo}
                disabled={savingTitle}
              />
            </View>
          </View>
        ) : (
          <View key={v._id}>
            {v.chapter?.trim() ? (
              <Text style={styles.chapterLabel} numberOfLines={1}>
                {v.chapter.trim()}
              </Text>
            ) : null}
            <SaCatalogRow
            title={v.title || 'Untitled'}
            subtitle={`Class ${v.classNumber} · ${resolveCatalogSubjectName(v) || '—'} · ${v.productCode}${
              (v as { maxStreamQuality?: string }).maxStreamQuality
                ? ` · ${(v as { maxStreamQuality?: string }).maxStreamQuality}`
                : ''
            }`}
            active={previewId === v._id}
            actions={[
              {
                icon: 'play-circle-outline',
                label: 'View video',
                onPress: () => void openVideoPreview(v),
                disabled: !hasOttCatalogPlayableSource(v),
              },
              { icon: 'create-outline', label: 'Edit name', onPress: () => startEditVideo(v) },
              { icon: 'trash-outline', label: 'Delete', onPress: () => removeVideo(v._id), danger: true },
            ]}
          />
          </View>
        ),
      )}
      {!filtered.length ? (
        <Text style={styles.empty}>
          {catalogSearch || catalogClassFilter !== 'all' || catalogSubjectFilter !== 'all'
            ? 'No videos match these filters.'
            : 'No videos for this product.'}
        </Text>
      ) : null}

      <OttCatalogPreviewModal
        visible={previewShellVisible}
        title={previewTitle}
        loading={previewLoading}
        error={previewError}
        mode={previewMode}
        url={previewUrl}
        stream={streamPreview}
        onClose={closePreview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  chapterLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 4,
    marginTop: 4,
  },
  editBlock: {
    marginBottom: 10,
    padding: spacing.sm,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
});
