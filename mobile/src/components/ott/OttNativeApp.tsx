import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttOfflineVideoPlayer } from '@/src/components/ott/OttOfflineVideoPlayer';
import { OttStreamPlayer } from '@/src/components/ott/OttStreamPlayer';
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
  fetchOttUsage,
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
} from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { OttUsageSectionNative } from '@/src/components/ott/OttUsageSectionNative';
import { ResponsiveShell } from '@/src/components/ResponsiveShell';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { useAuth } from '@/src/lib/auth';
import { resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import {
  parseOttDeepLinkAction,
  resolveDeepLinkOttAction,
  type OttDeepLinkAction,
} from '@/src/lib/ott-navigation';

type Tab = 'browse' | 'downloads' | 'usage';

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
  const { user } = useAuth();
  const offlineRole: 'student' | 'admin' | 'teacher' =
    audience === 'admin' ? 'admin' : audience === 'teacher' ? 'teacher' : 'student';
  const offlineScope = resolveOttOfflineScope(offlineRole, user?.id || user?._id);
  const insets = useSafeAreaInsets();
  const { listColumns, screenPadding, isWideLayout, isLandscape, isTv } = useDeviceFormFactor();
  const gridMode = listColumns > 1;
  useOttScreenProtection(true);
  const [tab, setTab] = useState<Tab>('browse');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [catalog, setCatalog] = useState<OttCatalogItem[]>([]);
  const [offline, setOffline] = useState<OfflineOttFile[]>([]);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [usage, setUsage] = useState<OttUsageReport | null>(null);
  const [usageLoading, setUsageLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const deepLinkHandled = useRef<string | null>(null);

  useOttLandscape(!!playing || !!streaming);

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

  const load = useCallback(async (options?: { refresh?: boolean }) => {
    const isRefresh = options?.refresh === true;
    const local = await listOfflineFiles(offlineScope);
    setOffline(local);

    try {
      setUsageLoading(true);
      const [catalogRes, q, usageRes] = await Promise.all([
        fetchOttCatalogMobile(audience),
        fetchOttQuota(audience),
        fetchOttUsage(audience),
      ]);
      setCatalog(catalogRes.items);
      setCatalogError(catalogRes.items.length ? null : catalogRes.error || null);
      setQuota(q);
      setUsage(usageRes);
      setUsageLoading(false);
    } catch {
      setCatalog([]);
      setUsage(null);
      setCatalogError('Could not load videos. Pull down to refresh.');
    } finally {
      setUsageLoading(false);
      if (!isRefresh) setLoading(false);
      setRefreshing(false);
    }
  }, [audience, offlineScope, user?.id, user?._id]);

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
    void load();
  }, [load]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load({ refresh: true });
    });
    return () => sub.remove();
  }, [load]);

  const removeDownload = useCallback(
    async (item: OfflineOttFile) => {
      if (audience === 'student') return;
      Alert.alert(
        'Delete download?',
        `Remove "${item.title}" from this device? You can download it again later.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              await removeOfflineOtt(item.contentId, offlineScope);
              await load({ refresh: true });
            },
          },
        ],
      );
    },
    [audience, offlineScope, load],
  );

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
    return map;
  }, [usage]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalog.filter((item) => {
      if (classFilter !== 'all') {
        const cn = String(item.classNumber || '').trim();
        if (cn !== classFilter) return false;
      }
      if (subjectFilter !== 'all') {
        const sub = (item.subjectName || '').trim().toLowerCase();
        if (sub !== subjectFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.subjectName || '').toLowerCase().includes(q) ||
        String(item.classNumber || '').includes(q)
      );
    });
  }, [catalog, query, classFilter, subjectFilter]);

  const classOptions = useMemo(() => {
    const nums = new Set<string>();
    catalog.forEach((item) => {
      if (item.classNumber) nums.add(String(item.classNumber));
    });
    return [...nums].sort((a, b) => Number(a) - Number(b));
  }, [catalog]);

  const subjectOptions = useMemo(() => {
    const names = new Set<string>();
    catalog.forEach((item) => {
      if (classFilter !== 'all' && String(item.classNumber || '') !== classFilter) return;
      if (item.subjectName) names.add(item.subjectName);
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [catalog, classFilter]);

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

  const startDownload = async (item: OttCatalogItem) => {
    const id = String(item._id);
    if (offlineIds.has(id)) {
      await playSavedOrAlert(id);
      return;
    }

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

    setBusyId(id);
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
      setDownloadingId(id);
      setDownloadProgress((prev) => ({ ...prev, [id]: 0 }));
      const local = await downloadOttToDevice(id, proxyUrl, title, offlineScope, (p) => {
        setDownloadProgress((prev) => ({ ...prev, [id]: p.percent }));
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
        Alert.alert('Downloaded', 'Saved for offline viewing. This download cannot be removed.');
      } else {
        Alert.alert('Downloaded', 'Saved on this device. Open the Downloads tab to play offline.');
      }
    } catch (e: unknown) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setBusyId(null);
      setDownloadingId(null);
      setDownloadProgress((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const startStream = async (item: OttCatalogItem) => {
    const id = String(item._id);
    setBusyId(id);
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
        const code = body?.code || body?.error;
        Alert.alert(
          code === 'VIEW_LIMIT_REACHED' ? 'View limit reached' : 'Cannot play video',
          body?.message ||
            res.message ||
            'Streaming is unavailable. Contact your administrator.',
        );
        return;
      }

      let nativePlaybackUrl = payload.hlsUrl || payload.nativePlaybackUrl || null;
      if (!nativePlaybackUrl || nativePlaybackUrl.includes('iframe.mediadelivery.net')) {
        const raw = item.downloadUrl || item.fileUrl;
        if (raw) {
          nativePlaybackUrl = await getOttContentDownloadProxyUrl(
            resolveMediaUrl(raw),
            payload.title || item.title || 'Video',
          );
        }
      }

      setStreaming({
        ...payload,
        title: payload.title || item.title || 'Video',
        hlsUrl: payload.hlsUrl,
        nativePlaybackUrl,
      });
    } catch (e: unknown) {
      Alert.alert('Stream failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setBusyId(null);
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
      setTab('downloads');
      void startDownload(catalogItem);
      return;
    }
    void startStream(catalogItem);
  }, [initialContentId, initialAction, loading, catalog, quota]);

  const listData: OttListItem[] = tab === 'browse' ? filteredCatalog : tab === 'downloads' ? offline : [];
  const listBottomPad = 24 + 56 + Math.max(insets.bottom, 8);
  const listTopPad = Math.max(insets.top, 8);
  const horizontalPad = isWideLayout ? screenPadding : Layout.screenPadding;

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

        {tab === 'browse' && catalog.length > 0 ? (
          <View style={[styles.filterRow, { marginHorizontal: horizontalPad }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
              <Pressable
                style={[styles.filterChip, classFilter === 'all' && styles.filterChipActive]}
                onPress={() => setClassFilter('all')}
              >
                <Text style={[styles.filterChipText, classFilter === 'all' && styles.filterChipTextActive]}>
                  All classes
                </Text>
              </Pressable>
              {classOptions.map((c) => (
                <Pressable
                  key={c}
                  style={[styles.filterChip, classFilter === c && styles.filterChipActive]}
                  onPress={() => setClassFilter(c)}
                >
                  <Text style={[styles.filterChipText, classFilter === c && styles.filterChipTextActive]}>
                    Class {c}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
              <Pressable
                style={[styles.filterChip, subjectFilter === 'all' && styles.filterChipActive]}
                onPress={() => setSubjectFilter('all')}
              >
                <Text style={[styles.filterChipText, subjectFilter === 'all' && styles.filterChipTextActive]}>
                  All subjects
                </Text>
              </Pressable>
              {subjectOptions.map((name) => (
                <Pressable
                  key={name}
                  style={[styles.filterChip, subjectFilter === name && styles.filterChipActive]}
                  onPress={() => setSubjectFilter(name)}
                >
                  <Text style={[styles.filterChipText, subjectFilter === name && styles.filterChipTextActive]}>
                    {name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <View style={[styles.tabs, isTv && styles.tabsTv, { marginHorizontal: horizontalPad }]}>
          {(
            [
              { key: 'browse' as const, label: 'Browse' },
              { key: 'downloads' as const, label: `Downloads (${offline.length})` },
              { key: 'usage' as const, label: 'Usage' },
            ] as const
          ).map((row) => (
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
      </View>
    ),
    [
      catalogError,
      catalog.length,
      classFilter,
      classOptions,
      horizontalPad,
      listTopPad,
      offline.length,
      query,
      quota,
      searchFocused,
      showDownload,
      showStream,
      subjectFilter,
      subjectOptions,
      tab,
      isTv,
    ],
  );

  if (loading) {
    return <LoadingView label="Loading Viswam OTT…" icon="tv-outline" />;
  }

  return (
    <ResponsiveShell style={styles.root} pad={false}>
      {playing ? (
        <View style={styles.playerOverlay} accessibilityViewIsModal>
          <OttOfflineVideoPlayer file={playing} onClose={() => setPlaying(null)} />
        </View>
      ) : null}
      {streaming ? (
        <View style={styles.playerOverlay} accessibilityViewIsModal>
          <OttStreamPlayer
            title={streaming.title}
            playbackUrl={streaming.playbackUrl}
            hlsUrl={streaming.hlsUrl}
            nativePlaybackUrl={streaming.nativePlaybackUrl}
            onClose={() => setStreaming(null)}
            onPlaybackStarted={() => {
              const contentId = streaming.contentId;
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
                void fetchOttUsage(audience).then(setUsage);
              });
            }}
          />
        </View>
      ) : null}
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
                : 'No downloads yet.'}
            </Text>
          )
        }
        ListFooterComponent={
          tab === 'usage' ? (
            <OttUsageSectionNative
              usage={usage}
              loading={usageLoading}
              perUserGb={quota?.schoolMonthlyDownloadGB}
            />
          ) : null
        }
        renderItem={({ item }) => {
          const cardStyle = [styles.videoCard, gridMode && styles.videoCardGrid];
          if (tab === 'downloads' && 'contentId' in item) {
            const off = item;
            return (
              <View style={cardStyle}>
                <View style={styles.thumb}>
                  <Ionicons name="film-outline" size={28} color={Colors.muted} />
                </View>
                <View style={styles.videoBody}>
                  <Text style={styles.videoTitle} numberOfLines={2}>
                    {off.title}
                  </Text>
                  <Text style={Typography.meta}>{formatBytes(off.bytes)}</Text>
                  <View style={styles.downloadActions}>
                    <Pressable
                      style={[Styles.btnPrimary, styles.downloadActionBtn]}
                      onPress={() => void playOffline(off)}
                    >
                      <Text style={Styles.btnPrimaryText}>Play offline</Text>
                    </Pressable>
                    {audience === 'admin' || audience === 'teacher' ? (
                      <Pressable
                        style={[styles.deleteBtn, styles.downloadActionBtn]}
                        onPress={() => void removeDownload(off)}
                      >
                        <Ionicons name="trash-outline" size={16} color="#fff" />
                        <Text style={styles.deleteBtnText}>Delete</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          }
          const vid = item as OttCatalogItem;
          const id = String(vid._id);
          const saved = offlineIds.has(id);
          const isNew = !saved;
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
                {usageByVideo.get(id) ? (
                  <Text style={styles.usageLine}>
                    {usageByVideo.get(id)?.downloadBytes
                      ? `Downloaded ${formatBytes(usageByVideo.get(id)!.downloadBytes!)}`
                      : ''}
                    {usageByVideo.get(id)?.viewsUsed != null
                      ? `${usageByVideo.get(id)?.downloadBytes ? ' · ' : ''}Watched ${
                          usageByVideo.get(id)!.viewsUsed
                        }${
                          usageByVideo.get(id)!.maxViews != null
                            ? `/${usageByVideo.get(id)!.maxViews}`
                            : ''
                        } times`
                      : ''}
                  </Text>
                ) : null}
                <View style={styles.actionColumn}>
                  {showStream ? (
                    <Pressable
                      style={[Styles.btnPrimary, styles.actionBtn, styles.streamBtn]}
                      disabled={busyId === id}
                      onPress={() => void startStream(vid)}
                    >
                      {busyId === id && !saved ? (
                        <ActivityIndicator color={Colors.primaryForeground} />
                      ) : (
                        <Text style={Styles.btnPrimaryText}>Watch now</Text>
                      )}
                    </Pressable>
                  ) : null}
                  {showDownload ? (
                    <View style={styles.downloadBlock}>
                      <Pressable
                        style={[
                          Styles.btnPrimary,
                          styles.actionBtn,
                          styles.downloadBtn,
                          saved && styles.btnSaved,
                          quota?.canDownloadMore === false && !saved && styles.btnDisabled,
                        ]}
                        disabled={downloadingId === id || (busyId === id && !saved)}
                        onPress={() => void startDownload(vid)}
                      >
                        {downloadingId === id ? (
                          <Text style={Styles.btnPrimaryText}>
                            Downloading {downloadProgress[id] ?? 0}%
                          </Text>
                        ) : (
                          <Text style={Styles.btnPrimaryText}>
                            {saved
                              ? 'Play offline'
                              : quota?.canDownloadMore === false
                                ? 'Quota full'
                                : 'Download'}
                          </Text>
                        )}
                      </Pressable>
                      {downloadingId === id ? (
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              { width: `${downloadProgress[id] ?? 0}%` },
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
    gap: 8,
    marginBottom: 12,
  },
  filterScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.primaryForeground,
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
