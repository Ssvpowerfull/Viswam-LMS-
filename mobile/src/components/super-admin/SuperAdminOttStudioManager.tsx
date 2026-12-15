import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { OttCatalogPreviewModal } from '@/src/components/super-admin/OttCatalogPreviewModal';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { LoadingView } from '@/src/components/LoadingView';
import {
  sortByCatalogOrder,
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from '@/src/lib/catalog-order';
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
  ensureAbacusOttSubjectId,
  getProductClassNumbers,
  hydrateProductsCache,
  isLevelBasedProduct,
  provisionProductCurriculum,
  type Product,
} from '@/src/lib/super-admin/products';
import { buildSubjectSlots, dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { abacusVideoSlotLabel, groupAbacusVideos, resolveAbacusVideoSlot } from '@/src/lib/abacus-video-groups';
import {
  abacusOttSelectionLabel,
  buildAbacusCategoryChips,
  buildAbacusLevelChips,
  catalogItemMatchesAbacusFilter,
  formatAbacusOttCatalogLabel,
  isAbacusOttProduct,
  loadAbacusOttCatalog,
  resolveAbacusOttSubjectId,
  sortAbacusOttClassNumbers,
  uniqueAbacusCatalogFilterLabels,
  ABACUS_OTT_CURRICULUM_CLASS,
} from '@/src/lib/super-admin/abacus-ott-slots';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import { OTT_MAX_QUALITY_OPTIONS } from '@/src/lib/school-form-options';
import { fetchPathTopicFolders, type PathTopicFolder } from '@/src/lib/super-admin/path-topic-folders';
import { OttPublishScheduleFields } from '@/src/components/super-admin/OttPublishScheduleFields';
import {
  buildPublishSchedulePayload,
  DEFAULT_OTT_PUBLISH_FORM,
  validatePublishScheduleForm,
  type OttPublishScheduleForm,
} from '@/src/lib/ott-publish-schedule';

const NEW_CHAPTER = '__new__';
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
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [chapter, setChapter] = useState('');
  // Chapters (Paths folders) of the selected program; students see one folder per chapter.
  const [chapterFolders, setChapterFolders] = useState<PathTopicFolder[]>([]);
  const [chapterFolderId, setChapterFolderId] = useState(NEW_CHAPTER);
  const [title, setTitle] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [maxStreamQuality, setMaxStreamQuality] = useState('720p');
  const [schedule, setSchedule] = useState<OttPublishScheduleForm>({ ...DEFAULT_OTT_PUBLISH_FORM });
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

  const isAbacusProduct = useMemo(
    () => isAbacusOttProduct(productCode, selectedProduct?.name),
    [productCode, selectedProduct?.name],
  );

  const pickedChapter = isAbacusProduct ? null : chapterFolders.find((f) => f._id === chapterFolderId) ?? null;

  useEffect(() => {
    setChapterFolders([]);
    setChapterFolderId(NEW_CHAPTER);
    if (!productCode || isAbacusProduct) return;
    let cancelled = false;
    fetchPathTopicFolders(productCode)
      .then((rows) => {
        if (cancelled) return;
        const active = rows
          .filter((f) => f.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
        setChapterFolders(active);
        if (active.length) setChapterFolderId(active[0]._id);
      })
      .catch(() => {
        /* no list: the Chapter name box still works */
      });
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, productCode]);

  const levelBased = useMemo(
    () => isLevelBasedProduct(selectedProduct) && !isAbacusProduct,
    [selectedProduct, isAbacusProduct],
  );

  const slotWord = levelBased ? 'Level' : 'Class';
  const slotWordPlural = levelBased ? 'levels' : 'classes';
  const tagWord = isAbacusProduct ? 'Category' : levelBased ? 'Category' : 'Subject';
  const formatSlotLabel = (classNumber: string) =>
    levelBased ? `Level ${classNumber}` : `Class ${classNumber}`;

  const handleProductChange = (code: string) => {
    // Re-picking the current program must not clear its lists: they reload only when the program changes.
    if (code === productCode) return;
    setProductCode(code);
    setClassNum('');
    setSubjectId('');
    // Drop the old program's lists now; otherwise Class/Subject show them until the new ones load.
    setClasses([]);
    setSubjects([]);
    setAbacusCategory('');
    setAbacusLevel('');
    setCatalogClassFilter('all');
    setCatalogSubjectFilter('all');
    setCatalogSearch('');
  };

  const chipSubjects = useMemo(
    () =>
      isAbacusProduct
        ? []
        : dedupeChipItems(
            buildSubjectSlots(selectedProduct ?? null, classNum, subjects).map((s) => ({
              id: s.id,
              label: s.label,
              key: s.key,
            })),
          ),
    [isAbacusProduct, selectedProduct, classNum, subjects],
  );

  const abacusCategoryChips = useMemo(
    () => (isAbacusProduct ? buildAbacusCategoryChips(abacusCatalog) : []),
    [isAbacusProduct, abacusCatalog],
  );

  const abacusLevelChips = useMemo(
    () =>
      isAbacusProduct && abacusCategory
        ? buildAbacusLevelChips(abacusCatalog, abacusCategory)
        : [],
    [isAbacusProduct, abacusCatalog, abacusCategory],
  );

  const resolvedAbacusSubjectId = useMemo(
    () =>
      isAbacusProduct && abacusLevel
        ? resolveAbacusOttSubjectId(subjects, abacusLevel, ABACUS_OTT_CURRICULUM_CLASS, abacusCategory)
        : '',
    [isAbacusProduct, subjects, abacusLevel],
  );

  const refreshVideos = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    if (!silent) setRefreshingCatalog(true);
    try {
      const rows = (await fetchChannelContent('ott')).rows;
      setVideos((prev) => mergeListOnRefresh(prev, rows, silent));
    } catch {
      setMsg('Could not refresh catalog - check connection and try again');
    } finally {
      setRefreshingCatalog(false);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Cached products unblock the UI immediately; fetch fresh data in parallel.
      const cached = await hydrateProductsCache();
      if (cached?.length) {
        setProducts(cached);
        setProductCode((prev) => prev || cached[0]?.code || '');
        setLoading(false);
      }
      await Promise.all([
        fetchProducts().then((prods) => {
          if (!prods.length) return;
          setProducts(prods);
          setProductCode((prev) => prev || prods[0]?.code || '');
        }),
        refreshVideos({ silent: true }),
      ]);
    } finally {
      setLoading(false);
    }
  }, [refreshVideos]);

  const syncCurriculum = useCallback(async () => {
    if (!productCode || !selectedProduct) return;
    const abacus = isAbacusOttProduct(productCode, selectedProduct.name);
    if (!abacus) {
      const classNums = getProductClassNumbers(selectedProduct);
      if (classNums.length) {
        const result = await provisionProductCurriculum(productCode, { classNumbers: classNums });
        if (!result.ok) {
          setMsg(result.message || 'Could not sync curriculum');
        }
      }
    }
    const data = await fetchProductCurriculum(productCode);
    setClasses(data.classes.map((c) => ({ classNumber: c.classNumber })));
    setSubjects(data.subjects);
  }, [productCode, selectedProduct]);

  const canSaveVideo = useMemo(() => {
    if (!fileUrl || !title.trim() || !productCode) return false;
    if (isAbacusProduct) {
      return Boolean(abacusCategory && abacusLevel && subjectId);
    }
    return Boolean(classNum && subjectId);
  }, [
    fileUrl,
    title,
    productCode,
    isAbacusProduct,
    abacusCategory,
    abacusLevel,
    subjectId,
    classNum,
  ]);

  useEffect(() => {
    if (!isAbacusProduct) {
      setAbacusCatalog([]);
      setAbacusCategory('');
      setAbacusLevel('');
      return;
    }
    let cancelled = false;
    void loadAbacusOttCatalog()
      .then((catalog) => {
        if (!cancelled) setAbacusCatalog(catalog);
      })
      .catch(() => {
        if (!cancelled) setAbacusCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, productCode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void syncCurriculum();
  }, [syncCurriculum]);

  useEffect(() => {
    if (!isAbacusProduct || !abacusCategory || !abacusLevel || !productCode) return;
    let cancelled = false;
    void (async () => {
      const linked = await ensureAbacusOttSubjectId(
        productCode,
        abacusLevel,
        ABACUS_OTT_CURRICULUM_CLASS,
        abacusCategory,
      );
      if (cancelled) return;
      if (linked.ok && linked.subjectId) {
        setSubjectId(linked.subjectId);
        const data = await fetchProductCurriculum(productCode);
        if (!cancelled) setSubjects(data.subjects);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAbacusProduct, abacusCategory, abacusLevel, productCode]);

  useEffect(() => {
    if (isAbacusProduct) return;
    if (!classes.length) return;
    if (!classNum) setClassNum(classes[0].classNumber);
  }, [isAbacusProduct, classes, classNum]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    if (!abacusCategoryChips.length) {
      setAbacusCategory('');
      return;
    }
    if (!abacusCategory || !abacusCategoryChips.some((c) => c.id === abacusCategory)) {
      setAbacusCategory(abacusCategoryChips[0].id);
    }
  }, [isAbacusProduct, abacusCategoryChips, abacusCategory]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    setAbacusLevel('');
  }, [isAbacusProduct, abacusCategory]);

  useEffect(() => {
    if (!isAbacusProduct) return;
    if (!abacusLevelChips.length) {
      setAbacusLevel('');
      return;
    }
    if (!abacusLevel || !abacusLevelChips.some((l) => l.id === abacusLevel)) {
      setAbacusLevel(abacusLevelChips[0].id);
    }
  }, [isAbacusProduct, abacusLevelChips, abacusLevel]);

  useEffect(() => {
    if (!isAbacusProduct) {
      if (chipSubjects.length) setSubjectId(chipSubjects[0].id);
      return;
    }
    setSubjectId(resolvedAbacusSubjectId);
  }, [isAbacusProduct, resolvedAbacusSubjectId, chipSubjects, productCode]);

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
        !isAbacusProduct &&
        catalogClassFilter !== 'all' &&
        !classFilterValuesMatch(String(v.classNumber || ''), catalogClassFilter)
      ) {
        return;
      }
      if (isAbacusProduct) {
        const label = formatAbacusOttCatalogLabel(
          resolveCatalogSubjectName(v),
          abacusCatalog,
        );
        if (label) rawNames.push(label);
        return;
      }
      const n = extractPlainSubjectName(resolveCatalogSubjectName(v));
      if (n) rawNames.push(n);
    });
    if (isAbacusProduct) return uniqueAbacusCatalogFilterLabels(rawNames);
    return uniqueCatalogSubjectFilterLabels(rawNames);
  }, [videos, productCode, catalogClassFilter, isAbacusProduct, abacusCatalog]);

  const catalogRowSubtitle = useCallback(
    (v: ChannelContent) => {
      const subjectLabel = isAbacusProduct
        ? abacusVideoSlotLabel(v, abacusCatalog)
        : extractPlainSubjectName(resolveCatalogSubjectName(v)) || '-';
      const quality = (v as { maxStreamQuality?: string }).maxStreamQuality;
      const slot =
        !isAbacusProduct && v.classNumber != null && v.classNumber !== ''
          ? formatSlotLabel(String(v.classNumber))
          : '';
      const parts = [slot, subjectLabel, v.productCode, quality].filter(Boolean);
      return parts.join(' · ');
    },
    [isAbacusProduct, abacusCatalog, levelBased],
  );

  const filtered = useMemo(() => {
    const term = catalogSearch.trim().toLowerCase();
    const rows = videos.filter((v) => {
      if (productCode && !sameProductCode(v.productCode, productCode)) return false;
      if (
        !isAbacusProduct &&
        catalogClassFilter !== 'all' &&
        !classFilterValuesMatch(String(v.classNumber || ''), catalogClassFilter)
      ) {
        return false;
      }
      if (isAbacusProduct) {
        if (!catalogItemMatchesAbacusFilter(v, catalogSubjectFilter, abacusCatalog)) {
          return false;
        }
      } else if (catalogSubjectFilter !== 'all') {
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
    const ordered = isAbacusProduct ? sortByCatalogOrder(rows) : sortVideosByChapter(rows);
    if (!isAbacusProduct) return ordered;
    return groupAbacusVideos(ordered, abacusCatalog).flatMap((group) =>
      group.levels.flatMap((level) => level.items),
    );
  }, [
    videos,
    productCode,
    catalogClassFilter,
    catalogSubjectFilter,
    catalogSearch,
    isAbacusProduct,
    abacusCatalog,
  ]);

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
      const text = 'OTT catalog uses uploaded files - YouTube links cannot be previewed here';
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
      // Ask even without a stream id: the list may predate the Bunny upload.
      const api = await fetchOttCatalogPreview(item._id);
      if (api.code === 'STREAM_NOT_READY') {
        setPreviewError(api.message || 'Video not ready yet. Try again in a minute.');
        setPreviewLoading(false);
        return;
      }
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
      // Android returns content:// URIs - upload uses FormData (no full cache copy).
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
        setMsg('Video uploaded - tap View uploaded video to preview, then Save to catalog');
      } else {
        setMsg(up.message || 'Upload failed');
      }
    } finally {
      setSaving(false);
    }
  };

  const saveVideo = async () => {
    const saveClassNum = isAbacusProduct ? ABACUS_OTT_CURRICULUM_CLASS : classNum;
    if (!productCode || !saveClassNum || !title.trim() || !fileUrl) {
      setMsg(isAbacusProduct ? 'Upload video and fill title' : 'Upload video and fill title, class');
      return;
    }
    if (isAbacusProduct) {
      if (!abacusCategory || !abacusLevel) {
        setMsg('Select Abacus category and level');
        return;
      }
    } else if (!subjectId) {
      setMsg('Upload video and fill title, class, subject');
      return;
    }

    let saveSubjectId = subjectId;
    if (isAbacusProduct && abacusLevel) {
      if (!saveSubjectId) {
        setSaving(true);
        setMsg(`Linking ${abacusOttSelectionLabel(abacusCategory, abacusLevel)}…`);
        const linked = await ensureAbacusOttSubjectId(
          productCode,
          abacusLevel,
          saveClassNum,
          abacusCategory,
        );
        if (!linked.ok || !linked.subjectId) {
          setSaving(false);
          setMsg(
            linked.message ||
              `Curriculum not linked for ${abacusOttSelectionLabel(abacusCategory, abacusLevel)}`,
          );
          return;
        }
        saveSubjectId = linked.subjectId;
        setSubjectId(linked.subjectId);
        const data = await fetchProductCurriculum(productCode);
        setSubjects(data.subjects);
      }
    } else if (!saveSubjectId) {
      setMsg('Upload video and fill title, class, subject');
      return;
    }

    const lower = fileUrl.toLowerCase();
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
      setMsg('OTT requires uploaded files, not YouTube links');
      return;
    }
    const scheduleError = validatePublishScheduleForm(schedule);
    if (scheduleError) {
      setMsg(scheduleError);
      return;
    }
    setSaving(true);
    const res = await createChannelContent({
      contentChannel: 'ott',
      productCode,
      subjectId: saveSubjectId,
      classNumber: saveClassNum,
      abacusCategory: isAbacusProduct ? abacusCategory : '',
      abacusLevel: isAbacusProduct ? abacusLevel : '',
      chapter: pickedChapter ? pickedChapter.name : chapter.trim(),
      ...(pickedChapter ? { pathTopicFolderId: pickedChapter._id } : {}),
      title: title.trim(),
      fileUrl,
      size: fileSize,
      maxStreamQuality,
      publishSchedule: buildPublishSchedulePayload(schedule),
    });
    setSaving(false);
    if (res.ok) {
      setChapter('');
      setTitle('');
      setSchedule({ ...DEFAULT_OTT_PUBLISH_FORM });
      setFileUrl('');
      setFileSize(0);
      setLocalPreviewUri(null);
      closePreview();
      await refreshVideos({ silent: true });
      const subjectLabel = isAbacusProduct
        ? abacusOttSelectionLabel(abacusCategory, abacusLevel)
        : chipSubjects.find((s) => s.id === subjectId)?.label || '';
      setMsg(
        subjectLabel
          ? `Added to OTT catalog (${subjectLabel}) - streaming setup continues in background`
          : 'Added to OTT catalog - streaming setup continues in background',
      );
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
        {!isAbacusProduct && classes.length ? (
          <OttFilterDropdown
            label={slotWord}
            value={classNum}
            options={classes.map((c) => ({
              value: c.classNumber,
              label: formatSlotLabel(c.classNumber),
            }))}
            onChange={setClassNum}
          />
        ) : null}
        {isAbacusProduct && abacusCategoryChips.length ? (
          <OttFilterDropdown
            label="Category"
            value={abacusCategory}
            options={abacusCategoryChips.map((c) => ({ value: c.id, label: c.label }))}
            onChange={setAbacusCategory}
          />
        ) : null}
        {isAbacusProduct && abacusLevelChips.length ? (
          <OttFilterDropdown
            label="Level"
            value={abacusLevel}
            options={abacusLevelChips.map((l) => ({ value: l.id, label: l.label }))}
            onChange={setAbacusLevel}
          />
        ) : null}
        {!isAbacusProduct && chipSubjects.length ? (
          <OttFilterDropdown
            label={tagWord}
            value={subjectId}
            options={chipSubjects.map((s) => ({ value: s.id, label: s.label }))}
            onChange={setSubjectId}
          />
        ) : null}
        {isAbacusProduct && abacusLevel && !resolvedAbacusSubjectId ? (
          <Text style={styles.warnText}>
            Linking {abacusOttSelectionLabel(abacusCategory, abacusLevel)}… reopen OTT Studio if this
            stays more than a few seconds.
          </Text>
        ) : null}
        {!isAbacusProduct && chapterFolders.length ? (
          <OttFilterDropdown
            label="Chapter"
            value={chapterFolderId}
            options={[
              ...chapterFolders.map((f) => ({ value: f._id, label: f.name })),
              { value: NEW_CHAPTER, label: '+ New chapter' },
            ]}
            onChange={setChapterFolderId}
          />
        ) : null}
        {!pickedChapter ? (
          <SaField
            label={chapterFolders.length ? 'New chapter name' : 'Chapter name'}
            value={chapter}
            onChangeText={setChapter}
            placeholder="e.g. Chapter 1 - Introduction"
          />
        ) : null}
        <SaField label="Video title" value={title} onChangeText={setTitle} />
        <OttFilterDropdown
          label="Max quality"
          value={maxStreamQuality}
          options={OTT_MAX_QUALITY_OPTIONS.map((q) => ({ value: q, label: q }))}
          onChange={setMaxStreamQuality}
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
        <OttPublishScheduleFields value={schedule} onChange={setSchedule} />
        <SaButton
          label="Save to OTT catalog"
          onPress={() => void saveVideo()}
          loading={saving}
          disabled={!canSaveVideo}
        />
      </SaPanel>

      <SectionTitle>Catalog ({filtered.length}{refreshingCatalog ? ' · updating…' : ''})</SectionTitle>
      <SaField
        label="Search catalog"
        value={catalogSearch}
        onChangeText={setCatalogSearch}
        placeholder="Title, subject, class…"
      />
      {!isAbacusProduct && catalogClassChips.length > 1 ? (
        <OttFilterDropdown
          label={`Filter by ${slotWord.toLowerCase()}`}
          value={catalogClassFilter}
          options={catalogClassChips.map((c) => ({
            value: c,
            label: c === 'all' ? `All ${slotWordPlural}` : formatSlotLabel(c),
          }))}
          onChange={setCatalogClassFilter}
        />
      ) : null}
      {catalogSubjectNames.length > 0 ? (
        <OttFilterDropdown
          label={isAbacusProduct ? 'Filter by level' : levelBased ? 'Filter by category' : 'Filter by subject'}
          value={catalogSubjectFilter}
          options={[
            { value: 'all', label: levelBased ? 'All categories' : 'All subjects' },
            ...catalogSubjectNames.map((n) => ({ value: n, label: n })),
          ]}
          onChange={setCatalogSubjectFilter}
        />
      ) : null}
      {filtered.map((v, index) => {
        const section = isAbacusProduct ? resolveAbacusVideoSlot(v, abacusCatalog) : null;
        const previous =
          index > 0 && isAbacusProduct
            ? resolveAbacusVideoSlot(filtered[index - 1], abacusCatalog)
            : null;
        const showCategory = Boolean(section && (!previous || previous.category !== section.category));
        const showLevel = Boolean(
          section &&
            (!previous || previous.category !== section.category || previous.level !== section.level),
        );
        return editingVideoId === v._id ? (
          <View key={v._id} style={styles.editBlock}>
            <SaField
              label="Chapter name"
              value={editingChapter}
              onChangeText={setEditingChapter}
              placeholder="e.g. Chapter 1 - Introduction"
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
            {showCategory && section ? (
              <Text style={styles.sectionTitle}>{section.category}</Text>
            ) : null}
            {showLevel && section ? (
              <Text style={styles.levelTitle}>{section.level}</Text>
            ) : null}
            {!isAbacusProduct && videoCatalogShowsChapterHeader(filtered, index) ? (
              <Text style={styles.sectionTitle}>{videoCatalogChapterLabel(v.chapter)}</Text>
            ) : null}
            <SaCatalogRow
            title={v.title || 'Untitled'}
            subtitle={catalogRowSubtitle(v)}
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
        );
      })}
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
  sectionTitle: { fontSize: 13, fontWeight: '800', marginTop: 16, marginBottom: 4, letterSpacing: 0.4 },
  levelTitle: { fontSize: 14, fontWeight: '700', marginTop: 8, marginBottom: 4 },
  warnText: { fontSize: 12, color: '#B7791F', marginTop: 6, marginBottom: 4 },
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
