import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { LoadingView } from '@/src/components/LoadingView';
import { getYouTubeEmbedUrl } from '@/src/lib/learning-path-content';
import { resolveMediaUrl } from '@/src/lib/media-url';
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
  fetchChannelContent,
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
import { OTT_MAX_QUALITY_OPTIONS } from '@/src/lib/school-form-options';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import { colors, spacing } from '@/src/theme';

export function SuperAdminOttStudioManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCode, setProductCode] = useState('');
  const [videos, setVideos] = useState<ChannelContent[]>([]);
  const [classes, setClasses] = useState<{ classNumber: string }[]>([]);
  const [subjects, setSubjects] = useState<{ _id: string; name: string; classNumber?: string }[]>([]);
  const [classNum, setClassNum] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [maxStreamQuality, setMaxStreamQuality] = useState('720p');
  const [catalogClassFilter, setCatalogClassFilter] = useState('all');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMode, setPreviewMode] = useState<'video' | 'youtube' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.code === productCode),
    [products, productCode],
  );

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

  const load = useCallback(async () => {
    setLoading(true);
    const prods = await fetchProducts();
    setProducts(prods);
    if (prods.length && !productCode) setProductCode(prods[0].code);
    setVideos(await fetchChannelContent('ott'));
    setLoading(false);
  }, [productCode]);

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

  const filtered = videos.filter((v) => {
    if (productCode && v.productCode !== productCode) return false;
    if (catalogClassFilter !== 'all' && String(v.classNumber) !== catalogClassFilter) return false;
    return true;
  });

  const catalogClassChips = useMemo(() => {
    const nums = new Set<string>();
    videos.forEach((v) => {
      if (productCode && v.productCode !== productCode) return;
      if (v.classNumber != null && v.classNumber !== '') nums.add(String(v.classNumber));
    });
    return ['all', ...[...nums].sort((a, b) => parseInt(a, 10) - parseInt(b, 10))];
  }, [videos, productCode]);

  const closePreview = () => {
    setPreviewTitle('');
    setPreviewMode(null);
    setPreviewUrl(null);
    setPreviewId(null);
  };

  const openVideoPreview = (item: ChannelContent) => {
    const file = item.fileUrl?.trim();
    if (!file) {
      setMsg('No video file for this item');
      return;
    }
    const resolved = resolveMediaUrl(file);
    const yt = getYouTubeEmbedUrl(resolved);
    if (yt) {
      setPreviewTitle(item.title || 'Video');
      setPreviewMode('youtube');
      setPreviewUrl(yt);
      setPreviewId(item._id);
      return;
    }
    if (file.includes('youtube') || file.includes('youtu.be')) {
      setMsg('OTT catalog uses uploaded files — YouTube links cannot be previewed here');
      return;
    }
    setPreviewTitle(item.title || 'Video');
    setPreviewMode('video');
    setPreviewUrl(resolved);
    setPreviewId(item._id);
  };

  const pickVideo = async () => {
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: 'video/*',
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    setSaving(true);
    setMsg('Uploading video… 0%');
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
            }
          },
        },
      );
      if (up.fileUrl) {
        setFileUrl(up.fileUrl);
        setFileSize(asset.size || 0);
        setPreviewTitle(title.trim() || asset.name || 'Uploaded video');
        setPreviewMode('video');
        setPreviewUrl(resolveMediaUrl(up.fileUrl));
        setPreviewId(null);
        setMsg('Video uploaded — preview below, then save to catalog');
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
      title: title.trim(),
      fileUrl,
      size: fileSize,
      maxStreamQuality,
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setFileUrl('');
      setFileSize(0);
      setVideos(await fetchChannelContent('ott'));
      setMsg('Added to OTT catalog');
    } else {
      setMsg(res.message || 'Save failed');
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
              setVideos(await fetchChannelContent('ott'));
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
      <Pressable style={styles.linkTile} onPress={() => router.push('/super-admin/ott-access')}>
        <Text style={styles.linkTitle}>OTT school access</Text>
        <Text style={styles.linkSub}>Hide classes & videos per school</Text>
      </Pressable>

      {products.length ? (
        <>
          <Text style={styles.miniLabel}>Product filter</Text>
          <ChipRow
            items={products.map((p) => ({ id: p.code, label: p.name }))}
            selected={productCode}
            onSelect={setProductCode}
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
              setPreviewTitle(title.trim() || 'Uploaded video');
              setPreviewMode('video');
              setPreviewUrl(resolveMediaUrl(fileUrl));
              setPreviewId(null);
            }}
          />
        ) : null}
        <SaButton label="Save to OTT catalog" onPress={() => void saveVideo()} loading={saving} />
      </SaPanel>

      {previewMode && previewUrl ? (
        <InlineContentPreview
          title={previewTitle}
          mode={previewMode}
          url={previewUrl}
          openExternalUrl={previewUrl}
          onClose={closePreview}
          modal
          expanded
        />
      ) : null}

      <SectionTitle>Catalog ({filtered.length})</SectionTitle>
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
      {filtered.map((v) => (
        <View key={v._id} style={[styles.row, previewId === v._id && styles.rowActive]}>
          <Text style={styles.rowTitle}>{v.title || 'Untitled'}</Text>
          <Text style={styles.rowSub}>
            Class {v.classNumber} · {v.productCode}
            {(v as { maxStreamQuality?: string }).maxStreamQuality
              ? ` · ${(v as { maxStreamQuality?: string }).maxStreamQuality}`
              : ''}
          </Text>
          <View style={styles.rowActions}>
            <SaButton
              label="View video"
              variant="outline"
              onPress={() => openVideoPreview(v)}
              disabled={!v.fileUrl}
            />
            <SaButton label="Delete" variant="danger" onPress={() => removeVideo(v._id)} />
          </View>
        </View>
      ))}
      {!filtered.length ? <Text style={styles.empty}>No videos for this product.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xl },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  linkTile: {
    padding: spacing.md,
    backgroundColor: colors.surfaceMint,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderMint,
    marginBottom: spacing.md,
  },
  linkTitle: { fontWeight: '800', color: colors.navy, fontSize: 15 },
  linkSub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  panel: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  row: {
    marginBottom: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowActive: {
    backgroundColor: colors.surfaceMint,
    borderRadius: 12,
    paddingHorizontal: 8,
    marginHorizontal: -8,
  },
  rowTitle: { fontWeight: '700', color: colors.text },
  rowSub: { fontSize: 11, color: colors.textMuted, marginBottom: 8 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.lg },
});
