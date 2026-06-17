import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttOfflineVideoPlayer } from '@/src/components/ott/OttOfflineVideoPlayer';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { OttStreamPlayer } from '@/src/components/ott/OttStreamPlayer';
import { OttActiveDownloadsBanner } from '@/src/components/ott/OttActiveDownloadsBanner';
import { LoadingView } from '@/src/components/LoadingView';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { useHideRoleTabBar } from '@/src/navigation/tabBarVisibility';
import {
  confirmAdminOttDownload,
  confirmOttDownload,
  confirmOttStreamStart,
  confirmTeacherOttDownload,
  fetchOttCatalogMobile,
  fetchOttQuota,
  fetchOttQuotaResetRequest,
  fetchOttUsage,
  submitOttQuotaResetRequest,
  type OttQuotaResetRequest,
  type OttUsageReport,
  requestAdminOttDownload,
  requestOttDownload,
  requestOttStream,
  requestTeacherOttDownload,
  resolveOttMode,
  type OttAudience,
  type OttCatalogItem,
  type OttQuotaStatus,
  type OttStreamPayload,
} from '@/src/lib/ott-api';
import { getOttContentDownloadProxyUrl, resolveMediaUrl } from '@/src/lib/media-url';
import {
  downloadOttToDevice,
  formatBytes,
  getOfflineFile,
  listOfflineFiles,
  removeOfflineOtt,
  toPlaybackUri,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { OttUsageSectionNative } from '@/src/components/ott/OttUsageSectionNative';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { TeacherScopeFiltersNative } from '@/src/components/teacher/TeacherScopeFiltersNative';
import { ResponsiveShell } from '@/src/components/ResponsiveShell';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { markPlaybackOrientationDesired, restorePortraitAfterPlayback } from '@/src/lib/app-orientation';
import { useAuth } from '@/src/lib/auth';
import { normalizeOttAccountId, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import { dedupePlaybackUris, prioritizePlaybackUris } from '@/src/lib/ott-stream-playback';
import {
  parseOttDeepLinkAction,
  resolveDeepLinkOttAction,
  type OttDeepLinkAction,
} from '@/src/lib/ott-navigation';
import {
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
} from '@/src/lib/admin-api';
import {
  fetchTeacherDashboard,
  normalizeTeacherProductCode,
  teacherClassOptionsFromScope,
  teacherSubjectOptionsFromScope,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { classFilterValuesMatch, catalogItemMatchesSubjectFilter, resolveCatalogSubjectName } from '@/src/lib/subject-names';

type Tab = 'browse' | 'usage';

type DownloadProgressState = {
  percent: number;
  bytesWritten?: number;
  bytesExpected?: number;
};

type Props = {
  audience?: OttAudience;
  initialContentId?: string;
  initialAction?: OttDeepLinkAction;
};

type OttDownloadPayload = {
  alreadyDownloaded?: boolean;
  downloadUrl?: string;
  bytes?: number;
  title?: string;
};

type OttListItem = OttCatalogItem | OfflineOttFile;

/** Viswam OTT — browse catalog, Watch now (stream) and/or Download (offline) per school mode. */
export function OttNativeApp({
  audience = 'student',
  initialContentId,
  initialAction = 'auto',
}: Props) {
  const { user, loading: authLoading } = useAuth();
  const offlineRole: 'student' | 'admin' | 'teacher' =
    audience === 'admin' ? 'admin' : audience === 'teacher' ? 'teacher' : 'student';
  const accountId = useMemo(() => normalizeOttAccountId(user), [user]);
  const offlineScope = useMemo<OttOfflineStorageScope>(
    () => resolveOttOfflineScope(offlineRole, accountId),
    [offlineRole, accountId],
  );
  const insets = useSafeAreaInsets();
  const { listColumns, screenPadding, isWideLayout, isLandscape, isTv } = useDeviceFormFactor();
  const gridMode = listColumns > 1;
  const [tab, setTab] = useState<Tab>('browse');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [productFilter, setProductFilter] = useState('all');
  const [catalog, setCatalog] = useState<OttCatalogItem[]>([]);
  const [offline, setOffline] = useState<OfflineOttFile[]>([]);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [usage, setUsage] = useState<OttUsageReport | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [pendingQuotaRequest, setPendingQuotaRequest] = useState<OttQuotaResetRequest | null>(null);
  const [submittingQuotaRequest, setSubmittingQuotaRequest] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadProgressState>>({});
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const deepLinkHandled = useRef<string | null>(null);
  const loadSeq = useRef(0);

  const usesScopeFilters = audience === 'admin' || audience === 'teacher';

  const screenProtectionOn = quota?.screenProtectionEnabled !== false;
  useOttScreenProtection(screenProtectionOn);

  const closeOfflinePlayback = useCallback(() => {
    void restorePortraitAfterPlayback();
    setPlaying(null);
  }, []);

  const closeStreamPlayback = useCallback(() => {
    void restorePortraitAfterPlayback();
    setStreaming(null);
    void fetchOttUsage(audience).then(setUsage);
  }, [audience]);

  useLayoutEffect(() => {
    if (playing || streaming) {
      markPlaybackOrientationDesired(true);
    }
  }, [playing, streaming]);

  const ottMode = resolveOttMode(quota);
  const showDownload =
    ottMode === 'download' || ottMode === 'hybrid'
      ? quota?.downloadsEnabled !== false
      : false;
  const showStream =
    ottMode === 'stream' || ottMode === 'hybrid'
      ? quota?.streamingEnabled !== false
      : false;

  useHideRoleTabBar(!!playing || !!streaming);

  const ottTabs = useMemo(() => {
    const tabs: { key: Tab; label: string }[] = [{ key: 'browse', label: 'Browse' }];
    tabs.push({ key: 'usage', label: 'Usage' });
    return tabs;
  }, []);

  const activeDownloads = useMemo(() => {
    return Object.entries(downloadProgress).map(([id, row]) => {
      const fromCatalog = catalog.find((v) => String(v._id) === id);
      return {
        id,
        title: fromCatalog?.title || 'Video',
        percent: row.percent,
        bytesWritten: row.bytesWritten,
        bytesExpected: row.bytesExpected,
      };
    });
  }, [catalog, downloadProgress]);

  const canRequestQuotaReset = audience === 'admin' || audience === 'teacher';

  const handleQuotaResetRequest = useCallback(
    (message: string) => {
      void (async () => {
        setSubmittingQuotaRequest(true);
        const res = await submitOttQuotaResetRequest(audience, message);
        setSubmittingQuotaRequest(false);
        if (res.ok) {
          setPendingQuotaRequest(res.data || null);
          Alert.alert('Request sent', res.message || 'Super admin will review your quota reset request.');
        } else {
          Alert.alert('Request failed', res.message || 'Could not submit request');
        }
      })();
    },
    [audience],
  );

  const load = useCallback(async (options?: { refresh?: boolean }) => {
    const isRefresh = options?.refresh === true;
    const seq = ++loadSeq.current;
    const scope = offlineScope;

    void listOfflineFiles(scope).then((local) => {
      if (seq === loadSeq.current) setOffline(local);
    });

    if (!isRefresh) setLoading(true);
    setRefreshing(isRefresh);

    try {
      const catalogPromise = fetchOttCatalogMobile(audience, { bustCache: isRefresh });
      const quotaPromise = fetchOttQuota(audience);

      const catalogRes = await catalogPromise;
      if (seq !== loadSeq.current) return;
      setCatalog((prev) => {
        if (catalogRes.items.length) return catalogRes.items;
        if (prev.length && catalogRes.error) return prev;
        return catalogRes.items;
      });
      setCatalogError(catalogRes.items.length ? null : catalogRes.error || null);
      setLoading(false);

      const q = await quotaPromise;
      if (seq !== loadSeq.current) return;
      setQuota(q);

      setUsageLoading(true);
      const [usageRes, scopeData, pendingReq] = await Promise.all([
        fetchOttUsage(audience),
        audience === 'admin'
          ? fetchAdminProductWorkspace().then(buildSchoolAdminProductScope)
          : audience === 'teacher'
            ? fetchTeacherDashboard().then((d) => d?.productScope ?? null)
            : Promise.resolve(null),
        audience === 'admin' || audience === 'teacher'
          ? fetchOttQuotaResetRequest(audience)
          : Promise.resolve(null),
      ]);
      if (seq !== loadSeq.current) return;
      setProductScope(scopeData);
      setPendingQuotaRequest(pendingReq);
      setUsage(usageRes);
    } catch {
      if (seq !== loadSeq.current) return;
      setCatalogError('Could not load videos. Pull down to refresh.');
      setUsage(null);
      setLoading(false);
    } finally {
      if (seq !== loadSeq.current) return;
      setUsageLoading(false);
      setLoading(false);
      setRefreshing(false);
    }
  }, [audience, offlineScope]);

  const playOffline = useCallback(
    async (item: OfflineOttFile) => {
      const verified = await getOfflineFile(item.contentId, offlineScope);
      if (!verified) {
        Alert.alert(
          'File not found',
          'This download is missing on the device. Download again when you are online.',
        );
        void load();
        return;
      }
      setPlaying({
        ...verified,
        localUri: toPlaybackUri(verified.localUri),
      });
    },
    [offlineScope, load],
  );

  useEffect(() => {
    if (authLoading) return;
    void load();
  }, [load, authLoading]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load({ refresh: true });
    });
    return () => sub.remove();
  }, [load]);

  const offlineIds = useMemo(() => new Set(offline.map((o) => o.contentId)), [offline]);

  const usageByVideo = useMemo(() => {
    const map = new Map<
      string,
      { downloadBytes?: number; viewsUsed?: number; maxViews?: number | null }
    >();
    for (const row of usage?.downloads.items || []) {
      const prev = map.get(row.contentId) || {};
      map.set(row.contentId, { ...prev, downloadBytes: row.bytes });
    }
    for (const row of usage?.streams.items || []) {
      const prev = map.get(row.contentId) || {};
      map.set(row.contentId, {
        ...prev,
        viewsUsed: row.viewsUsed,
        maxViews: row.maxViews,
      });
    }
    for (const item of catalog) {
      const id = String(item._id);
      if (item.viewsUsed == null && item.maxViews == null) continue;
      const prev = map.get(id) || {};
      map.set(id, {
        ...prev,
        viewsUsed: Math.max(Number(prev.viewsUsed) || 0, Number(item.viewsUsed) || 0),
        maxViews: prev.maxViews ?? item.maxViews ?? null,
      });
    }
    return map;
  }, [usage, catalog]);

  const catalogClassOptions = useMemo(() => {
    const nums = new Set<string>();
    catalog.forEach((item) => {
      if (productFilter !== 'all') {
        if (
          normalizeTeacherProductCode(item.productCode) !==
          normalizeTeacherProductCode(productFilter)
        ) {
          return;
        }
      }
      if (item.classNumber) nums.add(String(item.classNumber));
    });
    return [...nums].sort((a, b) => Number(a) - Number(b));
  }, [catalog, productFilter]);

  const catalogSubjectOptions = useMemo(() => {
    const names = new Set<string>();
    catalog.forEach((item) => {
      if (productFilter !== 'all') {
        if (
          normalizeTeacherProductCode(item.productCode) !==
          normalizeTeacherProductCode(productFilter)
        ) {
          return;
        }
      }
      if (classFilter !== 'all' && String(item.classNumber || '') !== classFilter) return;
      const sub = resolveCatalogSubjectName(item);
      if (sub) names.add(sub);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [catalog, productFilter, classFilter]);

  const scopeClassOptions = useMemo(() => {
    if (!usesScopeFilters || !productScope) return catalogClassOptions;
    const fromScope = teacherClassOptionsFromScope(productScope, productFilter);
    return fromScope.length ? fromScope : catalogClassOptions;
  }, [usesScopeFilters, productScope, productFilter, catalogClassOptions]);

  const scopeSubjectOptions = useMemo(() => {
    if (!usesScopeFilters || !productScope) return catalogSubjectOptions;
    const fromScope = teacherSubjectOptionsFromScope(productScope, productFilter, classFilter);
    return fromScope.length ? fromScope : catalogSubjectOptions;
  }, [usesScopeFilters, productScope, productFilter, classFilter, catalogSubjectOptions]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (productFilter !== 'all') {
        if (
          normalizeTeacherProductCode(item.productCode) !==
          normalizeTeacherProductCode(productFilter)
        ) {
          return false;
        }
      }
      if (classFilter !== 'all' && !classFilterValuesMatch(String(item.classNumber || ''), classFilter)) {
        return false;
      }
      if (!catalogItemMatchesSubjectFilter(item, subjectFilter)) return false;
      if (!q) return true;
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.subjectName || '').toLowerCase().includes(q) ||
        String(item.classNumber || '').includes(q) ||
        String(item.productCode || '').toLowerCase().includes(q)
      );
    });
  }, [catalog, query, productFilter, classFilter, subjectFilter]);

  const productOptions = useMemo(() => {
    if (usesScopeFilters && productScope?.products?.length) {
      return [
        { value: 'all', label: 'All products' },
        ...productScope.products.map((p) => ({
          value: p.productCode,
          label: p.productName,
        })),
      ];
    }
    const codes = new Set<string>();
    catalog.forEach((item) => {
      const code = String(item.productCode || '').trim();
      if (code) codes.add(code);
    });
    return [
      { value: 'all', label: 'All products' },
      ...[...codes].sort((a, b) => a.localeCompare(b)).map((code) => ({ value: code, label: code })),
    ];
  }, [catalog, productScope, usesScopeFilters]);

  const classOptions = scopeClassOptions;

  const subjectOptions = scopeSubjectOptions;

  const classDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'All classes' },
      ...classOptions.map((c) => ({ value: c, label: `Class ${c}` })),
    ],
    [classOptions],
  );

  const subjectDropdownOptions = useMemo(
    () => [
      { value: 'all', label: 'All subjects' },
      ...subjectOptions.map((name) => ({ value: name, label: name })),
    ],
    [subjectOptions],
  );

  useEffect(() => {
    setClassFilter('all');
    setSubjectFilter('all');
  }, [productFilter]);

  useEffect(() => {
    setSubjectFilter('all');
  }, [classFilter]);

  const playSavedOrAlert = useCallback(
    async (contentId: string) => {
      const local = await getOfflineFile(contentId, offlineScope);
      if (local) {
        await playOffline(local);
        return true;
      }
      Alert.alert(
        'File not found',
        'This download is missing on the device. Download again when you are online.',
      );
      void load({ refresh: true });
      return false;
    },
    [load, offlineScope, playOffline],
  );

  const removeOfflineDownload = useCallback(
    (item: OttCatalogItem) => {
      const id = String(item._id);
      const title = item.title || 'this video';
      Alert.alert(
        'Remove offline download?',
        `Delete "${title}" from this device? You can download it again later when online.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                try {
                  await removeOfflineOtt(id, offlineScope);
                  if (playing?.contentId === id) {
                    void restorePortraitAfterPlayback();
                    setPlaying(null);
                  }
                  await load({ refresh: true });
                } catch (e: unknown) {
                  Alert.alert(
                    'Could not delete',
                    e instanceof Error ? e.message : 'Try again.',
                  );
                }
              })();
            },
          },
        ],
      );
    },
    [load, offlineScope, playing?.contentId],
  );

  const startDownload = async (item: OttCatalogItem) => {
    const id = String(item._id);
    if (offlineIds.has(id)) {
      await playSavedOrAlert(id);
      return;
    }
    if (downloadProgress[id]) return;

    if (quota?.downloadsEnabled === false) {
      Alert.alert('Downloads disabled', 'Contact super admin to enable OTT downloads for your school.');
      return;
    }
    if (quota && quota.canDownloadMore === false) {
      Alert.alert(
        'Quota reached',
        `Your monthly limit of ${quota.schoolMonthlyDownloadGB} GB is used. Try again next month.`,
      );
      return;
    }

    setDownloadProgress((prev) => ({ ...prev, [id]: { percent: 0 } }));
    try {
      const res =
        audience === 'admin'
          ? await requestAdminOttDownload(id)
          : audience === 'teacher'
            ? await requestTeacherOttDownload(id)
            : await requestOttDownload(id);

      const body = res.data as {
        success?: boolean;
        data?: OttDownloadPayload;
        message?: string;
      };
      const payload: OttDownloadPayload = body?.data ?? {};
      const downloadUrl = payload?.downloadUrl;
      if (!res.ok || !downloadUrl) {
        Alert.alert(
          'Download blocked',
          res.message || body?.message || 'Video file unavailable — re-upload in OTT Studio',
        );
        return;
      }

      const title = payload?.title || item.title || 'Video';
      const proxyUrl = await getOttContentDownloadProxyUrl(downloadUrl, title);
      const local = await downloadOttToDevice(id, proxyUrl, title, offlineScope, (p) => {
        setDownloadProgress((prev) => ({
          ...prev,
          [id]: {
            percent: p.percent,
            bytesWritten: p.bytesWritten,
            bytesExpected: p.bytesExpected,
          },
        }));
      });
      const info = await FileSystem.getInfoAsync(local.localUri);
      const bytes =
        info.exists && 'size' in info && typeof info.size === 'number'
          ? info.size
          : payload?.bytes || item.size || 0;

      if (!payload?.alreadyDownloaded) {
        if (audience === 'admin') {
          const confirm = await confirmAdminOttDownload(id, bytes);
          const q = (confirm.data as { data?: { quota?: OttQuotaStatus } })?.data?.quota;
          if (q) setQuota(q);
        } else if (audience === 'teacher') {
          const confirm = await confirmTeacherOttDownload(id, bytes);
          const q = (confirm.data as { data?: { quota?: OttQuotaStatus } })?.data?.quota;
          if (q) setQuota(q);
        } else {
          await confirmOttDownload(id, bytes);
        }
      }

      await load();
      if (audience === 'student') {
        Alert.alert('Downloaded', 'Saved for offline viewing. Tap Play offline on the video card.');
      } else {
        Alert.alert('Downloaded', 'Saved on this device. Tap Play offline on the video card.');
      }
    } catch (e: unknown) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setDownloadProgress((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const startStream = async (item: OttCatalogItem) => {
    const id = String(item._id);
    setStreamingId(id);
    try {
      const res = await requestOttStream(id, audience);
      const body = res.data as {
        success?: boolean;
        data?: OttStreamPayload;
        message?: string;
        code?: string;
        error?: string;
      };
      const payload = body?.data;
      if (!res.ok || !payload?.playbackUrl) {
        const fallbackUris = dedupePlaybackUris([
          item.downloadUrl ? resolveMediaUrl(item.downloadUrl) : null,
          item.fileUrl ? resolveMediaUrl(item.fileUrl) : null,
        ]);
        const fallbackCode = body?.code || body?.error || '';
        const canUseFallback =
          fallbackUris.length > 0 &&
          (fallbackCode === 'STREAM_NOT_CONFIGURED' ||
            fallbackCode === 'STREAM_PROVIDER_UNAVAILABLE' ||
            !payload?.playbackUrl);
        if (canUseFallback) {
          setStreaming({
            contentId: id,
            title: item.title || 'Video',
            playbackUrl: fallbackUris[0],
            hlsUrl: fallbackUris.find((u) => u.toLowerCase().includes('.m3u8')) || null,
            nativePlaybackUrl: fallbackUris[0],
            playbackUris: fallbackUris,
          });
          return;
        }
        const code = body?.code || body?.error;
        Alert.alert(
          code === 'VIEW_LIMIT_REACHED' ? 'View limit reached' : 'Cannot play video',
          body?.message ||
            res.message ||
            'Streaming is unavailable. Contact your administrator.',
        );
        return;
      }

      const title = payload.title || item.title || 'Video';
      const raw = item.downloadUrl || item.fileUrl;
      const proxyPlaybackUrl = raw
        ? await getOttContentDownloadProxyUrl(resolveMediaUrl(raw), title)
        : null;

      const nativePlaybackUris = prioritizePlaybackUris(
        dedupePlaybackUris([
          payload.downloadUrl,
          ...(payload.mp4Urls || []),
          payload.mp4Url,
          item.downloadUrl ? resolveMediaUrl(item.downloadUrl) : null,
          raw ? resolveMediaUrl(raw) : null,
          proxyPlaybackUrl,
          payload.hlsUrl,
          payload.nativePlaybackUrl,
        ]),
      );

      setStreaming({
        ...payload,
        title,
        hlsUrl: payload.hlsUrl,
        nativePlaybackUrl: nativePlaybackUris[0] || null,
        playbackUris: nativePlaybackUris,
      });
    } catch (e: unknown) {
      Alert.alert('Stream failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setStreamingId(null);
    }
  };

  const handlePrimaryVideoAction = async (item: OttCatalogItem) => {
    const id = String(item._id);
    if (offlineIds.has(id)) {
      await playSavedOrAlert(id);
      return;
    }
    if (showStream) {
      await startStream(item);
      return;
    }
    if (showDownload) {
      await startDownload(item);
    }
  };

  useEffect(() => {
    const contentId = String(initialContentId || '').trim();
    if (!contentId || loading || deepLinkHandled.current === contentId) return;

    const resolved = resolveDeepLinkOttAction(initialAction, quota);
    if (!resolved) return;

    deepLinkHandled.current = contentId;
    const catalogItem =
      catalog.find((entry) => String(entry._id) === contentId) ||
      ({ _id: contentId, title: 'Video' } satisfies OttCatalogItem);

    if (resolved === 'download') {
      if (showDownload) {
        void startDownload(catalogItem);
      }
      return;
    }
    void startStream(catalogItem);
  }, [initialContentId, initialAction, loading, catalog, quota, showDownload]);

  const listData: OttListItem[] = tab === 'browse' ? filteredCatalog : [];
  const listBottomPad = 24 + 56 + Math.max(insets.bottom, 8);
  const listTopPad = Math.max(insets.top, 8);
  const horizontalPad = isWideLayout ? screenPadding : Layout.screenPadding;

  const showBrowseFilters = useMemo(() => {
    if (tab !== 'browse' || loading) return false;
    if (usesScopeFilters) return true;
    if (catalog.length > 0) return true;
    return (
      productOptions.length > 1 ||
      classDropdownOptions.length > 1 ||
      subjectDropdownOptions.length > 1
    );
  }, [
    tab,
    loading,
    usesScopeFilters,
    catalog.length,
    productOptions.length,
    classDropdownOptions.length,
    subjectDropdownOptions.length,
  ]);

  const listHeader = useMemo(
    () => (
      <View>
        <View style={[styles.headerBar, { paddingTop: listTopPad + 14 }]}>
          <ViswamLogo size="md" showCompany={false} style={styles.headerBrand} />
          <Text style={[Typography.meta, styles.headerMeta]}>
            {showStream && showDownload
              ? 'Watch online or download videos for offline viewing on this device'
              : showStream
                ? 'Stream videos on this device'
                : 'Download videos to watch offline on this device'}
          </Text>
        </View>

        {quota && !quota.canDownloadMore && quota.downloadsEnabled !== false && showDownload ? (
          <View style={[styles.quotaWarnBanner, { marginHorizontal: horizontalPad }]}>
            <Text style={styles.quotaWarnBannerText}>
              Monthly download quota used ({formatBytes(quota.schoolBytesUsed)} /{' '}
              {quota.schoolMonthlyDownloadGB} GB). New downloads resume next month.
            </Text>
          </View>
        ) : null}

        {catalogError ? (
          <View style={[styles.errorBanner, { marginHorizontal: horizontalPad }]}>
            <Ionicons name="cloud-offline-outline" size={18} color="#b91c1c" />
            <Text style={styles.errorBannerText}>{catalogError}</Text>
          </View>
        ) : null}

        <TextInput
          style={[
            Styles.input,
            searchFocused && Styles.inputFocused,
            styles.search,
            { marginHorizontal: horizontalPad },
          ]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search videos"
          placeholderTextColor={Colors.muted}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
        />

        {showBrowseFilters ? (
          usesScopeFilters ? (
            <TeacherScopeFiltersNative
              productScope={productScope}
              selectedProduct={productFilter}
              selectedClass={classFilter}
              selectedSubject={subjectFilter}
              classOptions={scopeClassOptions}
              subjectOptions={scopeSubjectOptions}
              onProductChange={setProductFilter}
              onClassChange={setClassFilter}
              onSubjectChange={setSubjectFilter}
            />
          ) : (
            <View style={[styles.filterRow, { marginHorizontal: horizontalPad }]}>
              <View style={[styles.filterGrid, isWideLayout && styles.filterGridWide]}>
                {productOptions.length > 1 ? (
                  <OttFilterDropdown
                    label="Product"
                    value={productFilter}
                    options={productOptions}
                    onChange={setProductFilter}
                  />
                ) : null}
                <OttFilterDropdown
                  label="Class"
                  value={classFilter}
                  options={classDropdownOptions}
                  onChange={setClassFilter}
                />
                <OttFilterDropdown
                  label="Subject"
                  value={subjectFilter}
                  options={subjectDropdownOptions}
                  onChange={setSubjectFilter}
                />
              </View>
            </View>
          )
        ) : null}

        <View style={[styles.tabs, isTv && styles.tabsTv, { marginHorizontal: horizontalPad }]}>
          {ottTabs.map((row) => (
            <Pressable
              key={row.key}
              focusable={isTv}
              style={({ focused }) => [
                styles.tab,
                isTv && styles.tabTv,
                tab === row.key && styles.tabActive,
                isTv && focused && styles.tabTvFocused,
              ]}
              onPress={() => setTab(row.key)}
            >
              <Text style={[styles.tabText, tab === row.key && styles.tabTextActive]}>{row.label}</Text>
            </Pressable>
          ))}
        </View>

        {activeDownloads.length > 0 ? (
          <View style={{ marginHorizontal: horizontalPad, marginTop: 10 }}>
            <OttActiveDownloadsBanner items={activeDownloads} />
          </View>
        ) : null}
      </View>
    ),
    [
      activeDownloads,
      showBrowseFilters,
      loading,
      catalogError,
      classDropdownOptions,
      classFilter,
      horizontalPad,
      isWideLayout,
      listTopPad,
      ottTabs,
      productFilter,
      productOptions,
      productScope,
      query,
      quota,
      scopeClassOptions,
      scopeSubjectOptions,
      searchFocused,
      showDownload,
      showStream,
      subjectDropdownOptions,
      subjectFilter,
      tab,
      isTv,
      usesScopeFilters,
    ],
  );

  if (loading) {
    return <LoadingView label="Loading Viswam OTT…" icon="tv-outline" />;
  }

  return (
    <ResponsiveShell style={styles.root} pad={false}>
      <OttPlaybackModal visible={!!playing} onClose={closeOfflinePlayback}>
        {playing ? (
          <OttOfflineVideoPlayer
            file={playing}
            onClose={closeOfflinePlayback}
            screenProtectionEnabled={screenProtectionOn}
          />
        ) : null}
      </OttPlaybackModal>
      <OttPlaybackModal visible={!!streaming} onClose={closeStreamPlayback}>
        {streaming ? (
          <OttStreamPlayer
            title={streaming.title}
            playbackUrl={streaming.playbackUrl}
            hlsUrl={streaming.hlsUrl}
            nativePlaybackUrl={streaming.nativePlaybackUrl}
            playbackUris={streaming.playbackUris}
            screenProtectionEnabled={screenProtectionOn}
            onClose={closeStreamPlayback}
            onPlaybackStarted={() => {
              const contentId = streaming.contentId;
              const title = streaming.title;
              void confirmOttStreamStart(contentId, audience).then((result) => {
                if (!result) return;
                setCatalog((prev) =>
                  prev.map((item) =>
                    String(item._id) === String(contentId)
                      ? {
                          ...item,
                          viewsUsed: result.totalViews,
                          maxViews: result.maxViews,
                          viewsRemaining: result.viewsRemaining,
                        }
                      : item,
                  ),
                );
                setUsage((prev) => {
                  if (!prev) return prev;
                  const items = [...(prev.streams?.items || [])];
                  const idx = items.findIndex((row) => row.contentId === contentId);
                  const nextRow = {
                    contentId,
                    title: idx >= 0 ? items[idx].title : title,
                    viewsUsed: result.totalViews,
                    maxViews: result.maxViews,
                    viewsRemaining: result.viewsRemaining,
                    lastViewedAt: new Date().toISOString(),
                  };
                  if (idx >= 0) items[idx] = { ...items[idx], ...nextRow };
                  else items.unshift(nextRow);
                  return {
                    ...prev,
                    streams: { ...prev.streams, items },
                  };
                });
                void fetchOttUsage(audience).then(setUsage);
              });
            }}
          />
        ) : null}
      </OttPlaybackModal>
      <FlatList<OttListItem>
        key={`ott-grid-${listColumns}-${isLandscape ? 'landscape' : 'portrait'}`}
        style={styles.listFlex}
        data={listData}
        numColumns={listColumns}
        keyExtractor={(item) => ('contentId' in item ? item.contentId : String(item._id))}
        columnWrapperStyle={gridMode ? styles.columnWrap : undefined}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: listBottomPad, paddingHorizontal: horizontalPad },
        ]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ refresh: true });
            }}
            tintColor={Colors.primary}
          />
        }
        ListEmptyComponent={
          tab === 'usage' ? null : (
            <Text style={styles.empty}>
              {tab === 'browse'
                ? audience === 'teacher'
                  ? catalogError
                    ? 'Videos could not be loaded. Pull down to refresh.'
                    : 'No OTT videos for your assigned classes yet. Ask your school admin to upload videos in OTT Studio.'
                  : catalogError
                    ? 'Videos could not be loaded. Pull down to refresh.'
                    : 'No videos for your class yet.'
                : ''}
            </Text>
          )
        }
        ListFooterComponent={
          tab === 'usage' ? (
            <OttUsageSectionNative
              usage={usage}
              loading={usageLoading}
              perUserGb={quota?.schoolMonthlyDownloadGB}
              showRequestReset={canRequestQuotaReset}
              pendingRequest={pendingQuotaRequest}
              requesting={submittingQuotaRequest}
              onRequestReset={handleQuotaResetRequest}
            />
          ) : null
        }
        renderItem={({ item }) => {
          const cardStyle = [styles.videoCard, gridMode && styles.videoCardGrid];
          const vid = item as OttCatalogItem;
          const id = String(vid._id);
          const saved = offlineIds.has(id);
          const isNew = !saved;
          const dl = downloadProgress[id];
          const isDownloading = Boolean(dl);
          return (
            <View style={cardStyle}>
              <Pressable
                style={[styles.thumb, gridMode && styles.thumbGrid]}
                onPress={() => void handlePrimaryVideoAction(vid)}
                accessibilityRole="button"
                accessibilityLabel={`Play ${vid.title || 'video'}`}
              >
                <Ionicons name="play-circle-outline" size={32} color={Colors.primary} />
                {isNew ? (
                  <View style={styles.newBadge}>
                    <Text style={styles.newBadgeText}>NEW</Text>
                  </View>
                ) : null}
              </Pressable>
              <View style={styles.videoBody}>
                <Text style={styles.videoTitle} numberOfLines={2}>
                  {vid.title || 'Untitled'}
                </Text>
                <Text style={Typography.meta}>
                  {vid.subjectName ? `${vid.subjectName} · ` : ''}Class {vid.classNumber || '—'}
                  {vid.size ? ` · ${formatBytes(vid.size)}` : ''}
                </Text>
                {(() => {
                  const usageRow = usageByVideo.get(id);
                  const viewsUsed = usageRow?.viewsUsed;
                  const hasDownload = Boolean(usageRow?.downloadBytes);
                  const hasViews = viewsUsed != null && viewsUsed > 0;
                  if (!hasDownload && !hasViews) return null;
                  return (
                    <Text style={styles.usageLine}>
                      {hasDownload ? `Downloaded ${formatBytes(usageRow!.downloadBytes!)}` : ''}
                      {hasViews
                        ? `${hasDownload ? ' · ' : ''}Watched ${viewsUsed}${
                            usageRow!.maxViews != null ? `/${usageRow!.maxViews}` : ''
                          } times`
                        : ''}
                    </Text>
                  );
                })()}
                <View style={styles.actionColumn}>
                  {showStream ? (
                    <Pressable
                      style={[Styles.btnPrimary, styles.actionBtn, styles.streamBtn]}
                      disabled={streamingId === id || isDownloading}
                      onPress={() => void startStream(vid)}
                    >
                      {streamingId === id ? (
                        <ActivityIndicator color={Colors.primaryForeground} />
                      ) : (
                        <Text style={Styles.btnPrimaryText}>Watch now</Text>
                      )}
                    </Pressable>
                  ) : null}
                  {showDownload ? (
                    <View style={styles.downloadBlock}>
                      {saved && !isDownloading ? (
                        <View style={styles.downloadActions}>
                          <Pressable
                            style={[
                              Styles.btnPrimary,
                              styles.actionBtn,
                              styles.downloadBtn,
                              styles.downloadActionBtn,
                              styles.btnSaved,
                            ]}
                            disabled={streamingId === id}
                            onPress={() => void playSavedOrAlert(id)}
                          >
                            <Text style={Styles.btnPrimaryText}>Play offline</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.deleteBtn, styles.downloadActionBtn]}
                            disabled={streamingId === id}
                            onPress={() => removeOfflineDownload(vid)}
                            accessibilityLabel={`Delete offline download for ${vid.title || 'video'}`}
                          >
                            <Ionicons name="trash-outline" size={18} color="#fff" />
                            <Text style={styles.deleteBtnText}>Delete</Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Pressable
                          style={[
                            Styles.btnPrimary,
                            styles.actionBtn,
                            styles.downloadBtn,
                            quota?.canDownloadMore === false && styles.btnDisabled,
                          ]}
                          disabled={isDownloading || streamingId === id}
                          onPress={() => void startDownload(vid)}
                        >
                          {isDownloading ? (
                            <Text style={Styles.btnPrimaryText}>
                              Downloading {dl?.percent ?? 0}%
                            </Text>
                          ) : (
                            <Text style={Styles.btnPrimaryText}>
                              {quota?.canDownloadMore === false ? 'Quota full' : 'Download'}
                            </Text>
                          )}
                        </Pressable>
                      )}
                      {isDownloading ? (
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              { width: `${dl?.percent ?? 0}%` },
                            ]}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          );
        }}
      />
    </ResponsiveShell>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: Colors.background },
  listFlex: { flex: 1 },
  headerBar: {
    ...Styles.headerBar,
    paddingBottom: 12,
  },
  headerBrand: {
    marginBottom: 6,
  },
  headerMeta: {
    marginTop: 2,
  },
  quotaWarnBanner: {
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  quotaWarnBannerText: { fontSize: 12, lineHeight: 17, color: '#b91c1c', fontWeight: '600' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  errorBannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#b91c1c' },
  search: {
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
  },
  filterRow: {
    marginBottom: 12,
  },
  filterGrid: {
    gap: 10,
  },
  filterGridWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  tabsTv: {
    gap: 10,
    padding: 6,
    backgroundColor: 'rgba(11, 31, 58, 0.06)',
    borderRadius: 14,
  },
  tabTv: {
    minHeight: 52,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  tabTvFocused: {
    borderColor: '#34d399',
    backgroundColor: 'rgba(52, 211, 153, 0.2)',
    transform: [{ scale: 1.03 }],
  },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
    gap: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  tabText: { fontWeight: '600', fontSize: 12, color: Colors.textSecondary },
  tabTextActive: { color: Colors.primaryForeground },
  usageLine: { fontSize: 11, color: '#0369a1', marginTop: 4, fontWeight: '600' },
  playerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: '#000',
  },
  list: { flexGrow: 1 },
  columnWrap: { gap: 12, marginBottom: 12 },
  videoCard: {
    ...Styles.card,
    flexDirection: 'row',
    gap: 14,
    marginBottom: 12,
    padding: 14,
  },
  videoCardGrid: {
    flex: 1,
    flexDirection: 'column',
    marginBottom: 0,
    minWidth: 0,
  },
  thumb: {
    width: 88,
    height: 72,
    borderRadius: 10,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  thumbGrid: {
    width: '100%',
    height: 120,
  },
  newBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: Colors.accentLight,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  newBadgeText: { fontSize: 9, fontWeight: '700', color: Colors.accent },
  videoBody: { flex: 1, gap: 6 },
  videoTitle: { fontWeight: '700', fontSize: 15, color: Colors.text },
  btnSaved: { backgroundColor: Colors.primary },
  btnDisabled: { opacity: 0.55 },
  actionColumn: { gap: 8, alignSelf: 'stretch' },
  downloadBlock: { gap: 6, alignSelf: 'stretch' },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.surfaceSubtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: Colors.accent,
  },
  actionBtn: { alignSelf: 'stretch' },
  streamBtn: { backgroundColor: '#0d9488' },
  downloadBtn: { backgroundColor: Colors.primary },
  downloadActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  downloadActionBtn: { flexGrow: 1, minWidth: 120 },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#dc2626',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  deleteBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  policyBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  policyText: { flex: 1, fontSize: 12, lineHeight: 18, color: Colors.textSecondary },
  empty: { textAlign: 'center', color: Colors.muted, marginTop: 32, fontSize: 14 },
});
