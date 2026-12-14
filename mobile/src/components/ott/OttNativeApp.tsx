import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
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
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { useTabPressReset } from '@/src/navigation/tab-reset';
import { LoadingView } from '@/src/components/LoadingView';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { useHideRoleTabBar } from '@/src/navigation/tabBarVisibility';
import {
  confirmOttStreamStart,
  fetchOttCatalogMobile,
  fetchOttQuota,
  fetchOttUsage,
  formatOttStreamUsage,
  isOttStreamLimitReached,
  type OttUsageReport,
  requestAdminOttDownload,
  requestOttDownload,
  startOttStreamSession,
  requestTeacherOttDownload,
  ottShowDownload,
  ottShowStream,
  resolveOttDownloadTitle,
  resolveOttMode,
  type OttAudience,
  type OttCatalogItem,
  type OttQuotaStatus,
  type OttStreamPayload,
} from '@/src/lib/ott-api';
import {
  confirmOttDownloadForQuota,
  syncOfflineFilesToAccountQuota,
} from '@/src/lib/ott-quota-sync';
import { getOttContentDownloadProxyUrl, resolveMediaUrl } from '@/src/lib/media-url';
import {
  downloadOttToDevice,
  cancelOttDownload,
  formatBytes,
  getOfflineFile,
  isOttDownloadCancelledError,
  listActiveOttDownloads,
  listOfflineFiles,
  listPendingOttDownloads,
  OTT_OFFLINE_UNINSTALL_WARNING_SHORT,
  removeOfflineOtt,
  resumeParkedOttDownloads,
  subscribeOttDownloadProgress,
  toPlaybackUri,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { OttUsageSectionNative } from '@/src/components/ott/OttUsageSectionNative';
import { OttStreamingVideoCard } from '@/src/components/ott/OttStreamingVideoCard';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { TeacherScopeFiltersNative } from '@/src/components/teacher/TeacherScopeFiltersNative';
import { ResponsiveShell } from '@/src/components/ResponsiveShell';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { markPlaybackOrientationDesired, restorePortraitAfterPlayback, beginLandscapePlayback } from '@/src/lib/app-orientation';
import { useAndroidTvRemote } from '@/tv/useAndroidTvRemote';
import { useAuth } from '@/src/lib/auth';
import { normalizeOttAccountId, resolveOttAccountIdAsync, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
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
import { classFilterValuesMatch, catalogItemMatchesSubjectFilter, resolveCatalogSubjectName, uniqueCatalogSubjectFilterLabels } from '@/src/lib/subject-names';
import {
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from '@/src/lib/catalog-order';
import {
  STREAMING_BG,
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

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
  initialProductCode?: string;
};

type OttDownloadPayload = {
  alreadyDownloaded?: boolean;
  downloadUrl?: string;
  bytes?: number;
  title?: string;
  content?: { title?: string };
  download?: { title?: string };
};

type OttChapterHeader = { kind: 'chapter'; _id: string; label: string };
type OttListItem = OttCatalogItem | OfflineOttFile | OttChapterHeader;

/** Viswam OTT - browse catalog, Watch now (stream) and/or Download (offline) per school mode. */
export function OttNativeApp({
  audience = 'student',
  initialContentId,
  initialAction = 'auto',
  initialProductCode,
}: Props) {
  const { user, loading: authLoading } = useAuth();
  const offlineRole: 'student' | 'admin' | 'teacher' =
    audience === 'admin' ? 'admin' : audience === 'teacher' ? 'teacher' : 'student';
  const accountIdSync = useMemo(() => normalizeOttAccountId(user), [user]);
  const [offlineScope, setOfflineScope] = useState<OttOfflineStorageScope>(() =>
    resolveOttOfflineScope(offlineRole, accountIdSync),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const accountId = await resolveOttAccountIdAsync(user);
      if (cancelled) return;
      setOfflineScope(resolveOttOfflineScope(offlineRole, accountId));
    })();
    return () => {
      cancelled = true;
    };
  }, [offlineRole, user]);
  const insets = useSafeAreaInsets();
  const { listColumns, screenPadding, isWideLayout, isLandscape, isTv } = useDeviceFormFactor();
  const gridMode = listColumns > 1;
  const ActionPressable = isTv ? TvFocusablePressable : Pressable;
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
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, DownloadProgressState>>({});
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [quotaReady, setQuotaReady] = useState(false);
  const [highlightContentId, setHighlightContentId] = useState<string | null>(null);
  const deepLinkHandled = useRef<string | null>(null);
  const listRef = useRef<FlatList<OttListItem>>(null);
  const loadSeq = useRef(0);
  const lastLoadAtRef = useRef(0);
  const OTT_LOAD_TTL_MS = 90_000;

  const usesScopeFilters = audience === 'admin' || audience === 'teacher';
  const streamingUi = usesScopeFilters;
  const singleVideoFocus = initialAction === 'open' && !!String(initialContentId || '').trim();
  const [showAllVideos, setShowAllVideos] = useState(!singleVideoFocus);
  const videoFocusMode = singleVideoFocus && !showAllVideos;

  useEffect(() => {
    setShowAllVideos(!singleVideoFocus);
  }, [singleVideoFocus, initialContentId]);

  const screenProtectionOn = quota?.screenProtectionEnabled !== false;
  // Each player owns display protection and honors allowCasting. A second
  // protection owner here would blank mirroring even when the player allows it.
  useEffect(() => {
    if (screenProtectionOn) return;
    void import('@/src/lib/ott-cast-discovery')
      .then((m) => m.ensureOttCastDiscovery())
      .catch(() => undefined);
  }, [screenProtectionOn]);

  const closeOfflinePlayback = useCallback(() => {
    void restorePortraitAfterPlayback();
    setPlaying(null);
  }, []);

  const closeStreamPlayback = useCallback(() => {
    void restorePortraitAfterPlayback();
    setStreaming(null);
    void fetchOttUsage(audience).then(setUsage);
  }, [audience]);

  // Tapping the OTT pill in the bottom nav returns to the browse catalog root.
  useTabPressReset(
    'ott',
    useCallback(() => {
      setTab('browse');
      setQuery('');
      setClassFilter('all');
      setSubjectFilter('all');
      setProductFilter('all');
      setSearchFocused(false);
      setShowAllVideos(true);
      setPlaying((prev) => {
        if (prev) void restorePortraitAfterPlayback();
        return null;
      });
      setStreaming((prev) => {
        if (prev) void restorePortraitAfterPlayback();
        return null;
      });
    }, []),
  );

  useAndroidTvRemote({
    enabled: isTv && (!!playing || !!streaming),
    onBack: () => {
      if (streaming) {
        closeStreamPlayback();
        return true;
      }
      if (playing) {
        closeOfflinePlayback();
        return true;
      }
      return false;
    },
  });

  useLayoutEffect(() => {
    if (playing || streaming) {
      markPlaybackOrientationDesired(true);
    }
  }, [playing, streaming]);

  const ottMode = resolveOttMode(quota);
  const showDownload = ottShowDownload(quota);
  const showStream = ottShowStream(quota);

  useHideRoleTabBar(!!playing || !!streaming);

  const ottTabs = useMemo(() => {
    const tabs: { key: Tab; label: string }[] = [{ key: 'browse', label: 'Browse' }];
    if (!streamingUi) tabs.push({ key: 'usage', label: 'Usage' });
    return tabs;
  }, [streamingUi]);

  const activeDownloads = useMemo(() => {
    const finishedIds = new Set(offline.map((o) => o.contentId));
    return Object.entries(downloadProgress)
      .filter(([id, row]) => !(finishedIds.has(id) && (row.percent || 0) >= 100))
      .map(([id, row]) => {
        const fromCatalog = catalog.find((v) => String(v._id) === id);
        return {
          id,
          title: fromCatalog?.title || 'Video',
          percent: row.percent,
          bytesWritten: row.bytesWritten,
          bytesExpected: row.bytesExpected,
        };
      });
  }, [catalog, downloadProgress, offline]);

  const load = useCallback(async (options?: { refresh?: boolean }) => {
    const isRefresh = options?.refresh === true;
    const seq = ++loadSeq.current;
    const scope = offlineScope;

    void listOfflineFiles(scope).then((local) => {
      if (seq === loadSeq.current) setOffline(local);
    });

    if (!isRefresh) setLoading(true);
    setRefreshing(isRefresh);
    if (!isRefresh) setQuotaReady(false);

    try {
      const scopePromise =
        audience === 'admin'
          ? fetchAdminProductWorkspace().then(buildSchoolAdminProductScope)
          : audience === 'teacher'
            ? fetchTeacherDashboard().then((d) => d?.productScope ?? null)
            : Promise.resolve(null);

      const [catalogRes, q, usageRes, scopeData, syncRes] = await Promise.all([
        fetchOttCatalogMobile(audience, { bustCache: isRefresh }),
        fetchOttQuota(audience),
        fetchOttUsage(audience),
        scopePromise,
        syncOfflineFilesToAccountQuota(audience, scope).catch(() => null),
      ]);
      if (seq !== loadSeq.current) return;

      setQuota(syncRes?.quota || q);
      setQuotaReady(true);
      setCatalog((prev) => {
        if (catalogRes.items.length) return catalogRes.items;
        if (prev.length && catalogRes.error) return prev;
        return catalogRes.items;
      });
      setCatalogError(catalogRes.items.length ? null : catalogRes.error || null);
      setProductScope(scopeData);
      setUsage(usageRes);
      lastLoadAtRef.current = Date.now();
      if (syncRes && syncRes.synced > 0) {
        void fetchOttUsage(audience).then((fresh) => {
          if (seq === loadSeq.current) setUsage(fresh);
        });
        void fetchOttQuota(audience).then((fresh) => {
          if (seq === loadSeq.current && fresh) setQuota(fresh);
        });
      }
    } catch {
      if (seq !== loadSeq.current) return;
      setCatalogError('Could not load videos. Pull down to refresh.');
      setUsage(null);
      setQuotaReady(true);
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
      void beginLandscapePlayback();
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

  // Keep browse/folder download % in sync (incl. after screen-off resume / other screens).
  useEffect(() => {
    if (!String(offlineScope).includes(':')) return;

    const hydrate = async () => {
      void resumeParkedOttDownloads(offlineScope);
      const [pending, active] = await Promise.all([
        listPendingOttDownloads(offlineScope),
        Promise.resolve(listActiveOttDownloads(offlineScope)),
      ]);
      setDownloadProgress((prev) => {
        // Rebuild from live transfers only — drop stale completed entries.
        const next: Record<string, DownloadProgressState> = {};
        for (const row of [...pending, ...active]) {
          const prior = prev[row.contentId];
          const bytesWritten = Math.max(prior?.bytesWritten || 0, row.bytesWritten || 0);
          const bytesExpected = Math.max(prior?.bytesExpected || 0, row.bytesExpected || 0);
          const fromBytes =
            bytesExpected > 0
              ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
              : 0;
          const percent = Math.max(prior?.percent || 0, row.percent || 0, fromBytes);
          next[row.contentId] = { percent, bytesWritten, bytesExpected };
        }
        return next;
      });
    };

    void hydrate();

    const unsub = subscribeOttDownloadProgress((event) => {
      if (String(event.scope) !== String(offlineScope)) return;
      if (event.status === 'progress') {
        setDownloadProgress((prev) => {
          const prior = prev[event.contentId];
          const bytesWritten = Math.max(prior?.bytesWritten || 0, event.bytesWritten || 0);
          const bytesExpected = Math.max(prior?.bytesExpected || 0, event.bytesExpected || 0);
          const fromBytes =
            bytesExpected > 0
              ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
              : 0;
          const percent = Math.max(prior?.percent || 0, event.percent || 0, fromBytes);
          return {
            ...prev,
            [event.contentId]: { percent, bytesWritten, bytesExpected },
          };
        });
        return;
      }
      setDownloadProgress((prev) => {
        if (!prev[event.contentId]) return prev;
        const next = { ...prev };
        delete next[event.contentId];
        return next;
      });
      if (event.status === 'done') {
        const bytes = Math.max(0, event.bytesWritten || event.bytesExpected || 0);
        if (bytes > 0) {
          void confirmOttDownloadForQuota(audience, event.contentId, bytes).then((result) => {
            if (result.quota) setQuota(result.quota);
            void load({ refresh: true });
          });
        } else {
          void load({ refresh: true });
        }
      }
    });

    return unsub;
  }, [offlineScope, authLoading, load, audience]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (Date.now() - lastLoadAtRef.current < OTT_LOAD_TTL_MS) return;
      void load({ refresh: true });
    });
    return () => sub.remove();
  }, [load]);

  const offlineIds = useMemo(() => {
    const activeIds = new Set(
      Object.entries(downloadProgress)
        .filter(([, row]) => (row.percent || 0) < 100)
        .map(([id]) => id),
    );
    return new Set(
      offline.filter((o) => !activeIds.has(o.contentId)).map((o) => o.contentId),
    );
  }, [offline, downloadProgress]);

  const usageByVideo = useMemo(() => {
    const policyMax = quota?.maxVideoViews ?? null;
    const map = new Map<
      string,
      { downloadBytes?: number; viewsUsed?: number; maxViews?: number | null; limitReached?: boolean }
    >();
    for (const row of usage?.downloads.items || []) {
      const prev = map.get(row.contentId) || {};
      map.set(row.contentId, { ...prev, downloadBytes: row.bytes });
    }
    for (const row of usage?.streams.items || []) {
      const prev = map.get(row.contentId) || {};
      const maxViews = row.maxViews ?? policyMax ?? null;
      const viewsUsed = row.viewsUsed;
      map.set(row.contentId, {
        ...prev,
        viewsUsed,
        maxViews,
        limitReached: maxViews != null && viewsUsed >= maxViews,
      });
    }
    for (const item of catalog) {
      const id = String(item._id);
      const prev = map.get(id) || {};
      const maxViews = prev.maxViews ?? item.maxViews ?? policyMax ?? null;
      const viewsUsed = Math.max(Number(prev.viewsUsed) || 0, Number(item.viewsUsed) || 0);
      map.set(id, {
        ...prev,
        viewsUsed,
        maxViews,
        limitReached: maxViews != null && viewsUsed >= maxViews,
      });
    }
    return map;
  }, [usage, catalog, quota?.maxVideoViews]);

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
    const rawNames: string[] = [];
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
      if (sub) rawNames.push(sub);
    });
    return uniqueCatalogSubjectFilterLabels(rawNames);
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
    let items = catalog.filter((item) => {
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

    if (videoFocusMode && initialContentId) {
      const focusId = String(initialContentId).trim();
      items = items.filter((item) => String(item._id) === focusId);
      if (!items.length) {
        items = [{ _id: focusId, title: 'Video' }];
      }
    }

    return sortVideosByChapter(items);
  }, [catalog, query, productFilter, classFilter, subjectFilter, videoFocusMode, initialContentId]);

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
    const code = String(initialProductCode || '').trim();
    if (code) {
      setProductFilter(code);
    } else if (streamingUi) {
      setProductFilter('all');
    }
  }, [initialProductCode, streamingUi]);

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

  const cancelDownload = useCallback((contentId: string) => {
    void (async () => {
      await cancelOttDownload(contentId, offlineScope);
      setDownloadProgress((prev) => {
        const next = { ...prev };
        delete next[contentId];
        return next;
      });
    })();
  }, [offlineScope]);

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
        data?: {
          alreadyDownloaded?: boolean;
          downloadUrl?: string;
          subtitleUrl?: string | null;
          subtitleLanguage?: string | null;
          bytes?: number;
          title?: string;
          content?: { title?: string };
          download?: { title?: string };
        };
        message?: string;
      };
      const payload: NonNullable<(typeof body)['data']> = body?.data ?? {};
      const downloadUrl = payload?.downloadUrl;
      if (!res.ok || !downloadUrl) {
        Alert.alert(
          'Download blocked',
          res.message || body?.message || 'Video file unavailable - re-upload in OTT Studio',
        );
        return;
      }

      const title = resolveOttDownloadTitle(payload, item.title);
      const proxyUrl = await getOttContentDownloadProxyUrl(downloadUrl, title);
      const local = await downloadOttToDevice(
        id,
        proxyUrl,
        title,
        offlineScope,
        (p) => {
          setDownloadProgress((prev) => {
            const prior = prev[id];
            const bytesWritten = Math.max(prior?.bytesWritten || 0, p.bytesWritten || 0);
            const bytesExpected = Math.max(prior?.bytesExpected || 0, p.bytesExpected || 0);
            const fromBytes =
              bytesExpected > 0
                ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
                : 0;
            const percent = Math.max(prior?.percent || 0, p.percent || 0, fromBytes);
            return {
              ...prev,
              [id]: {
                percent,
                bytesWritten,
                bytesExpected,
              },
            };
          });
        },
        {
          classNumber: item.classNumber,
          subjectName: item.subjectName,
          productCode: item.productCode,
          subtitleUrl: payload?.subtitleUrl || item.subtitleUrl || null,
          subtitleLanguage: payload?.subtitleLanguage || item.subtitleLanguage || null,
        },
      );
      const info = await FileSystem.getInfoAsync(local.localUri);
      const bytes =
        info.exists && 'size' in info && typeof info.size === 'number'
          ? info.size
          : payload?.bytes || item.size || 0;

      if (!payload?.alreadyDownloaded) {
        const confirm = await confirmOttDownloadForQuota(audience, id, bytes);
        if (confirm.quota) setQuota(confirm.quota);
        if (!confirm.ok) {
          Alert.alert(
            'Downloaded on this device',
            'Saved offline, but account quota sync failed. Open Viswam OTT again while online so usage is counted on your login.',
          );
        }
      }

      await load();
      if (audience === 'student') {
        Alert.alert(
          'Downloaded',
          `Saved for offline viewing. Tap Play offline on the video card.\n\n${OTT_OFFLINE_UNINSTALL_WARNING_SHORT}`,
        );
      } else {
        Alert.alert(
          'Downloaded',
          `Saved on this device. Tap Play offline on the video card.\n\n${OTT_OFFLINE_UNINSTALL_WARNING_SHORT}`,
        );
      }
    } catch (e: unknown) {
      if (isOttDownloadCancelledError(e)) return;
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
    if (offlineIds.has(id)) {
      Alert.alert(
        'Already downloaded',
        'This video is saved on this device. Use Play offline to watch without using data.',
        [
          { text: 'OK', style: 'cancel' },
          { text: 'Play offline', onPress: () => void playSavedOrAlert(id) },
        ],
      );
      return;
    }
    if (isOttStreamLimitReached(item)) {
      Alert.alert(
        'View limit reached',
        `You have used all ${item.maxViews} streaming views for this video. Download it to watch offline, or contact your administrator.`,
      );
      return;
    }
    setStreamingId(id);
    try {
      const freshQuota = await fetchOttQuota(audience).catch(() => null);
      if (freshQuota) setQuota(freshQuota);
      const result = await startOttStreamSession(id, audience, item);
      if (!result.ok) {
        const code = result.code;
        Alert.alert(
          code === 'VIEW_LIMIT_REACHED' || /view limit reached/i.test(result.message)
            ? 'View limit reached'
            : 'Cannot play video',
          result.message,
        );
        return;
      }
      void beginLandscapePlayback();
      setStreaming(result.session);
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
    deepLinkHandled.current = null;
  }, [initialContentId, initialAction]);

  useEffect(() => {
    const contentId = String(initialContentId || '').trim();
    if (!contentId || loading || !quotaReady || deepLinkHandled.current === contentId) return;

    deepLinkHandled.current = contentId;

    if (initialAction === 'auto') {
      setTab('browse');
      setQuery('');
      setProductFilter('all');
      setClassFilter('all');
      setSubjectFilter('all');
      setHighlightContentId(contentId);
      return;
    }

    if (initialAction === 'open') {
      setTab('browse');
      setQuery('');
      setClassFilter('all');
      setSubjectFilter('all');
    }

    const resolved = resolveDeepLinkOttAction(initialAction, quota, quotaReady);
    if (!resolved) return;

    void (async () => {
      if (offlineIds.has(contentId)) {
        await playSavedOrAlert(contentId);
        return;
      }

      const catalogItem =
        catalog.find((entry) => String(entry._id) === contentId) ||
        ({ _id: contentId, title: 'Video' } satisfies OttCatalogItem);

      if (resolved === 'download') {
        if (showDownload) await startDownload(catalogItem);
        return;
      }
      await startStream(catalogItem);
    })();
  }, [
    initialContentId,
    initialAction,
    loading,
    quotaReady,
    catalog,
    quota,
    showDownload,
    showStream,
    offlineIds,
    playSavedOrAlert,
  ]);

  const listData: OttListItem[] = tab === 'browse'
    ? (streamingUi || !gridMode
        ? filteredCatalog.flatMap((item, index) => {
            const header: OttChapterHeader[] = videoCatalogShowsChapterHeader(filteredCatalog, index)
              ? [{
                  kind: 'chapter',
                  _id: `chapter:${videoCatalogChapterLabel(item.chapter)}:${index}`,
                  label: videoCatalogChapterLabel(item.chapter),
                }]
              : [];
            return [...header, item];
          })
        : filteredCatalog)
    : [];

  useEffect(() => {
    if (!highlightContentId || tab !== 'browse') return;
    const idx = listData.findIndex((item) => String((item as OttCatalogItem)._id) === highlightContentId);
    if (idx < 0) return;
    const timer = setTimeout(() => {
      listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.25 });
    }, 350);
    return () => clearTimeout(timer);
  }, [highlightContentId, listData, tab]);

  useEffect(() => {
    if (!highlightContentId) return;
    const timer = setTimeout(() => setHighlightContentId(null), 10000);
    return () => clearTimeout(timer);
  }, [highlightContentId]);

  const listBottomPad = 24 + 56 + Math.max(insets.bottom, 8);
  const listTopPad = Math.max(insets.top, 8);
  const horizontalPad = isWideLayout ? screenPadding : Layout.screenPadding;

  const showBrowseFilters = useMemo(() => {
    if (tab !== 'browse' || loading) return false;
    if (streamingUi || usesScopeFilters) return true;
    if (catalog.length > 0) return true;
    return (
      productOptions.length > 1 ||
      classDropdownOptions.length > 1 ||
      subjectDropdownOptions.length > 1
    );
  }, [
    tab,
    loading,
    streamingUi,
    usesScopeFilters,
    catalog.length,
    productOptions.length,
    classDropdownOptions.length,
    subjectDropdownOptions.length,
  ]);

  const listHeader = useMemo(
    () => (
      <View>
        {streamingUi ? (
          <View style={[styles.streamingHeader, { paddingTop: listTopPad + 8, paddingHorizontal: horizontalPad }]}>
            <Text style={styles.streamingTitle}>Videos</Text>
            <Text style={styles.streamingSub}>
              {filteredCatalog.length} video{filteredCatalog.length === 1 ? '' : 's'}
              {' · '}
              {showStream && showDownload
                ? 'Stream or save offline'
                : showStream
                  ? 'Stream on this device'
                  : 'Download to watch offline'}
            </Text>
          </View>
        ) : (
          <View style={[styles.headerBar, { paddingTop: listTopPad + 14 }]}>
            <ViswamLogo size="md" showCompany={false} style={styles.headerBrand} />
            <Text style={[Typography.meta, styles.headerMeta]}>
              {showStream && showDownload
                ? 'Watch online or download videos for offline viewing on this device'
                : showStream
                  ? 'Stream videos on this device'
                  : 'Download videos to watch offline on this device. Uninstalling the app deletes them.'}
            </Text>
          </View>
        )}

        {quota && !quota.canDownloadMore && quota.downloadsEnabled !== false && showDownload ? (
          <View
            style={[
              streamingUi ? styles.quotaWarnBannerDark : styles.quotaWarnBanner,
              { marginHorizontal: horizontalPad },
            ]}
          >
            <Text style={streamingUi ? styles.quotaWarnBannerTextDark : styles.quotaWarnBannerText}>
              Monthly download quota used ({formatBytes(quota.schoolBytesUsed)} /{' '}
              {quota.schoolMonthlyDownloadGB} GB). New downloads resume next month.
            </Text>
          </View>
        ) : null}

        {catalogError ? (
          <View
            style={[
              streamingUi ? styles.errorBannerDark : styles.errorBanner,
              { marginHorizontal: horizontalPad },
            ]}
          >
            <Ionicons name="cloud-offline-outline" size={18} color={streamingUi ? '#fca5a5' : '#b91c1c'} />
            <Text style={streamingUi ? styles.errorBannerTextDark : styles.errorBannerText}>
              {catalogError}
            </Text>
          </View>
        ) : null}

        {quotaReady && !quota ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLiveRegion="polite"
            accessibilityHint="Tries loading your school's video settings again"
            onPress={() => void load({ refresh: true })}
            style={[
              streamingUi ? styles.errorBannerDark : styles.errorBanner,
              { marginHorizontal: horizontalPad },
            ]}
          >
            <Ionicons name="alert-circle-outline" size={18} color={streamingUi ? '#fca5a5' : '#b91c1c'} />
            <Text style={streamingUi ? styles.errorBannerTextDark : styles.errorBannerText}>
              Could not load your school's video settings, so Watch and Download are off. Tap to retry.
            </Text>
          </Pressable>
        ) : null}

        <TextInput
          style={[
            streamingUi ? styles.searchStreaming : Styles.input,
            !streamingUi && searchFocused && Styles.inputFocused,
            streamingUi && searchFocused && styles.searchStreamingFocused,
            styles.search,
            { marginHorizontal: horizontalPad },
          ]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search videos"
          placeholderTextColor={streamingUi ? STREAMING_TEXT_MUTED : Colors.muted}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
        />

        {videoFocusMode ? (
          <ActionPressable
            style={[styles.browseAllBanner, { marginHorizontal: horizontalPad }]}
            onPress={() => setShowAllVideos(true)}
            accessibilityRole="button"
            accessibilityLabel="Show all videos"
          >
            <Ionicons name="albums-outline" size={18} color={STREAMING_GOLD} />
            <Text style={styles.browseAllBannerText}>
              Showing 1 video · Tap to browse all {catalog.length} videos
            </Text>
            <Ionicons name="chevron-forward" size={16} color={STREAMING_TEXT_MUTED} />
          </ActionPressable>
        ) : null}

        {showBrowseFilters ? (
          usesScopeFilters ? (
            <TeacherScopeFiltersNative
              variant={streamingUi ? 'dark' : 'light'}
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

        {ottTabs.length > 1 ? (
          <View style={[styles.tabs, isTv && styles.tabsTv, { marginHorizontal: horizontalPad }]}>
            {ottTabs.map((row) => {
              const TabButton = isTv ? TvFocusablePressable : Pressable;
              return (
              <TabButton
                key={row.key}
                focusable={isTv}
                style={(state) => {
                  const focused =
                    'focused' in state ? Boolean((state as { focused?: boolean }).focused) : false;
                  return [
                    styles.tab,
                    isTv && styles.tabTv,
                    tab === row.key && styles.tabActive,
                    isTv && focused && styles.tabTvFocused,
                  ];
                }}
                onPress={() => setTab(row.key)}
              >
                <Text style={[styles.tabText, tab === row.key && styles.tabTextActive]}>{row.label}</Text>
              </TabButton>
              );
            })}
          </View>
        ) : null}

        {activeDownloads.length > 0 ? (
          <View style={{ marginHorizontal: horizontalPad, marginTop: 10 }}>
            <OttActiveDownloadsBanner items={activeDownloads} onCancel={cancelDownload} />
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
      filteredCatalog.length,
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
      streamingUi,
      videoFocusMode,
      catalog.length,
    ],
  );

  if (loading) {
    return (
      <LoadingView
        label="Loading videos…"
        icon="tv-outline"
        variant={streamingUi ? 'dark' : 'light'}
      />
    );
  }

  return (
    <ResponsiveShell style={[styles.root, streamingUi && styles.rootStreaming]} pad={false}>
      <OttPlaybackModal visible={!!playing} onClose={closeOfflinePlayback}>
        {playing ? (
          <OttOfflineVideoPlayer
            file={playing}
            onClose={closeOfflinePlayback}
            screenProtectionEnabled={screenProtectionOn}
            allowCasting
            audience={audience}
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
            castUrl={streaming.castUrl}
            posterUrl={streaming.thumbnailUrl}
            subtitleUrl={streaming.subtitleUrl}
            screenProtectionEnabled={screenProtectionOn}
            allowCasting
            audience={audience}
            contentId={streaming.contentId}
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
        ref={listRef}
        key={`ott-grid-${streamingUi ? 1 : listColumns}-${isLandscape ? 'landscape' : 'portrait'}`}
        style={styles.listFlex}
        data={listData}
        numColumns={streamingUi ? 1 : listColumns}
        keyExtractor={(item) => ('contentId' in item ? item.contentId : String(item._id))}
        columnWrapperStyle={gridMode && !streamingUi ? styles.columnWrap : undefined}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: listBottomPad, paddingHorizontal: horizontalPad },
        ]}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews
        updateCellsBatchingPeriod={50}
        onScrollToIndexFailed={(info) => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0.25 });
          }, 100);
        }}
        ListHeaderComponent={listHeader}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load({ refresh: true });
            }}
            tintColor={streamingUi ? '#fff' : Colors.primary}
          />
        }
        ListEmptyComponent={
          tab === 'usage' ? null : (
            <Text style={[styles.empty, streamingUi && styles.emptyStreaming]}>
              {tab === 'browse'
                ? audience === 'teacher'
                  ? catalogError
                    ? 'Videos could not be loaded. Pull down to refresh.'
                    : 'No OTT videos for your assigned classes yet. Ask your school admin to upload videos in OTT Studio.'
                  : catalogError
                    ? 'Videos could not be loaded. Pull down to refresh.'
                    : audience === 'admin'
                      ? 'No OTT videos for your school yet. Videos appear here once they are published for your licensed programs.'
                      : 'No videos for your class yet.'
                : ''}
            </Text>
          )
        }
        ListFooterComponent={
          !streamingUi && tab === 'usage' ? (
            <OttUsageSectionNative
              usage={usage}
              loading={usageLoading}
              perUserGb={quota?.schoolMonthlyDownloadGB}
            />
          ) : null
        }
        renderItem={({ item }) => {
          if ('kind' in item && item.kind === 'chapter') {
            return <Text style={styles.chapterSection}>{item.label}</Text>;
          }
          const vid = item as OttCatalogItem;
          const id = String(vid._id);
          const highlighted = highlightContentId === id;
          const saved = offlineIds.has(id);
          const isNew = !saved;
          const dl = downloadProgress[id];
          const isDownloading = Boolean(dl);
          const usageRow = usageByVideo.get(id);
          const streamViewsUsed = usageRow?.viewsUsed ?? vid.viewsUsed;
          const streamMaxViews = usageRow?.maxViews ?? vid.maxViews ?? quota?.maxVideoViews ?? null;
          const streamItem: OttCatalogItem = {
            ...vid,
            viewsUsed: streamViewsUsed,
            maxViews: streamMaxViews,
            viewsRemaining:
              streamMaxViews != null
                ? Math.max(0, streamMaxViews - (Number(streamViewsUsed) || 0))
                : vid.viewsRemaining ?? null,
          };
          const streamLimitReached = isOttStreamLimitReached(streamItem);

          if (streamingUi) {
            return (
              <OttStreamingVideoCard
                item={streamItem}
                saved={saved}
                isNew={isNew}
                isDownloading={isDownloading}
                downloadPercent={dl?.percent}
                streamingId={streamingId}
                showStream={showStream}
                showDownload={showDownload}
                quotaFull={quota?.canDownloadMore === false}
                onPlayPrimary={() => void handlePrimaryVideoAction(vid)}
                onStream={() => void startStream(vid)}
                onDownload={() => void startDownload(vid)}
                onPlayOffline={() => void playSavedOrAlert(id)}
                onDeleteOffline={() => removeOfflineDownload(vid)}
              />
            );
          }

          const cardStyle = [
            styles.videoCard,
            gridMode && styles.videoCardGrid,
            highlighted && styles.videoCardHighlight,
          ];
          return (
            <View style={cardStyle}>
              <ActionPressable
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
              </ActionPressable>
              <View style={styles.videoBody}>
                {vid.chapter?.trim() ? (
                  <Text style={styles.videoChapter} numberOfLines={1}>
                    {vid.chapter.trim()}
                  </Text>
                ) : null}
                <Text style={styles.videoTitle} numberOfLines={2}>
                  {vid.title || 'Untitled'}
                </Text>
                <Text style={Typography.meta}>
                  {vid.subjectName ? `${vid.subjectName} · ` : ''}Class {vid.classNumber || '-'}
                  {vid.size ? ` · ${formatBytes(vid.size)}` : ''}
                </Text>
                {(() => {
                  const viewsUsed = streamViewsUsed;
                  const maxViews = streamMaxViews;
                  const hasDownload = Boolean(usageRow?.downloadBytes);
                  const hasViews = viewsUsed != null && viewsUsed > 0;
                  if (!hasDownload && maxViews == null && !hasViews) return null;
                  return (
                    <Text style={[styles.usageLine, streamLimitReached && styles.usageLineLimit]}>
                      {hasDownload ? `Downloaded ${formatBytes(usageRow!.downloadBytes!)}` : ''}
                      {maxViews != null || hasViews
                        ? `${hasDownload ? ' · ' : ''}${formatOttStreamUsage(viewsUsed, maxViews)}`
                        : ''}
                    </Text>
                  );
                })()}
                <View style={styles.actionColumn}>
                  {showStream && !saved ? (
                    <ActionPressable
                      style={[
                        Styles.btnPrimary,
                        styles.actionBtn,
                        styles.streamBtn,
                        (streamLimitReached || streamingId === id || isDownloading) && styles.btnDisabled,
                      ]}
                      disabled={streamingId === id || isDownloading || streamLimitReached}
                      onPress={() => void startStream(streamItem)}
                    >
                      {streamingId === id ? (
                        <ActivityIndicator color={Colors.primaryForeground} />
                      ) : (
                        <Text style={Styles.btnPrimaryText}>
                          {streamLimitReached ? 'Limit reached' : 'Watch now'}
                        </Text>
                      )}
                    </ActionPressable>
                  ) : null}
                  {showDownload ? (
                    <View style={styles.downloadBlock}>
                      {saved && !isDownloading ? (
                        <View style={styles.downloadActions}>
                          <ActionPressable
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
                          </ActionPressable>
                          <ActionPressable
                            style={[styles.deleteBtn, styles.downloadActionBtn]}
                            disabled={streamingId === id}
                            onPress={() => removeOfflineDownload(vid)}
                            accessibilityLabel={`Delete offline download for ${vid.title || 'video'}`}
                          >
                            <Ionicons name="trash-outline" size={18} color="#fff" />
                            <Text style={styles.deleteBtnText}>Delete</Text>
                          </ActionPressable>
                        </View>
                      ) : (
                        <ActionPressable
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
                        </ActionPressable>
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
  rootStreaming: { backgroundColor: STREAMING_BG },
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
  usageLineLimit: { color: '#b91c1c' },
  playerOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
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
  videoCardHighlight: {
    borderColor: Colors.primary,
    borderWidth: 2,
    backgroundColor: Colors.accentLight,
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
  videoChapter: { fontSize: 12, fontWeight: '700', color: Colors.muted },
  chapterSection: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: Colors.text,
    marginTop: 16,
    marginBottom: 6,
    width: '100%',
  },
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
  emptyStreaming: { color: STREAMING_TEXT_MUTED },
  streamingHeader: { marginBottom: 12, gap: 4 },
  streamingTitle: { color: '#fff', fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  streamingSub: { color: STREAMING_TEXT_MUTED, fontSize: 13 },
  browseAllBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  browseAllBannerText: {
    flex: 1,
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  searchStreaming: {
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 15,
  },
  searchStreamingFocused: {
    borderColor: 'rgba(255,255,255,0.35)',
  },
  quotaWarnBannerDark: {
    marginBottom: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
  },
  quotaWarnBannerTextDark: { fontSize: 12, lineHeight: 17, color: '#fca5a5', fontWeight: '600' },
  errorBannerDark: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(239,68,68,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
  },
  errorBannerTextDark: { flex: 1, fontSize: 13, lineHeight: 18, color: '#fca5a5' },
});
