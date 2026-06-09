import { useCallback, useEffect, useMemo, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { AdminOttGbPanel } from '@/src/components/admin/AdminOttGbPanel';
import {
  ActivityIndicator,
  Alert,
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
import { OttStreamPlayer } from '@/src/components/ott/OttStreamPlayer';
import { LoadingView } from '@/src/components/LoadingView';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import { useHideRoleTabBar } from '@/src/navigation/tabBarVisibility';
import {
  confirmAdminOttDownload,
  confirmOttDownload,
  confirmOttStreamStart,
  confirmTeacherOttDownload,
  fetchOttCatalogMobile,
  fetchOttQuota,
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
import { getOttContentDownloadProxyUrl } from '@/src/lib/media-url';
import {
  downloadOttToDevice,
  formatBytes,
  getOfflineFile,
  listOfflineFiles,
  toPlaybackUri,
  type OfflineOttFile,
} from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';

type Tab = 'browse' | 'downloads';

type Props = { audience?: OttAudience };

type OttDownloadPayload = {
  alreadyDownloaded?: boolean;
  downloadUrl?: string;
  bytes?: number;
  title?: string;
};

type OttListItem = OttCatalogItem | OfflineOttFile;

/** Download-only OTT — classical light UI, no streaming from the network. */
export function OttNativeApp({ audience = 'student' }: Props) {
  const offlineScope: 'student' | 'admin' | 'teacher' =
    audience === 'admin' ? 'admin' : audience === 'teacher' ? 'teacher' : 'student';
  const insets = useSafeAreaInsets();
  useOttScreenProtection(true);
  const [tab, setTab] = useState<Tab>('browse');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<OttCatalogItem[]>([]);
  const [offline, setOffline] = useState<OfflineOttFile[]>([]);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);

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
      const [catalogRes, q] = await Promise.all([
        fetchOttCatalogMobile(audience),
        fetchOttQuota(audience),
      ]);
      setCatalog(catalogRes.items);
      setCatalogError(catalogRes.items.length ? null : catalogRes.error || null);
      setQuota(q);
    } catch {
      setCatalog([]);
      setCatalogError('Could not load videos. Pull down to refresh.');
    } finally {
      if (!isRefresh) setLoading(false);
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
    void load();
  }, [load]);

  const offlineIds = useMemo(() => new Set(offline.map((o) => o.contentId)), [offline]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (item) =>
        (item.title || '').toLowerCase().includes(q) ||
        String(item.classNumber || '').includes(q),
    );
  }, [catalog, query]);

  const startDownload = async (item: OttCatalogItem) => {
    const id = String(item._id);
    if (offlineIds.has(id)) {
      const local = await getOfflineFile(id, offlineScope);
      if (local) {
        await playOffline(local);
      }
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
      const local = await downloadOttToDevice(id, proxyUrl, title, offlineScope);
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
        await playOffline(local);
      }
    } catch (e: unknown) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setBusyId(null);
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
      setStreaming({
        ...payload,
        title: payload.title || item.title || 'Video',
      });
    } catch (e: unknown) {
      Alert.alert('Stream failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setBusyId(null);
    }
  };

  const listData: OttListItem[] = tab === 'browse' ? filteredCatalog : offline;
  const listBottomPad = 24 + 56 + Math.max(insets.bottom, 8);
  const listTopPad = Math.max(insets.top, 8);

  const listHeader = useMemo(
    () => (
      <View>
        <View style={[styles.headerBar, { paddingTop: listTopPad + 14 }]}>
          <Text style={Typography.brand}>Viswam OTT</Text>
          <Text style={Typography.meta}>
            {audience === 'admin'
              ? 'Download to device — counts toward your personal monthly GB quota'
              : audience === 'teacher'
                ? 'Download scoped videos for offline viewing on this device'
                : 'Download to watch offline — streaming not available'}
          </Text>
        </View>

        {audience === 'admin' ? (
          <AdminOttGbPanel />
        ) : quota ? (
          <View style={styles.quotaCard}>
            <Text style={styles.quotaTitle}>Monthly download quota</Text>
            <Text style={Typography.meta}>
              You: {formatBytes(quota.schoolBytesUsed)} / {quota.schoolMonthlyDownloadGB} GB (
              {quota.monthKey})
            </Text>
            <Text style={Typography.meta}>
              Remaining: {formatBytes(quota.schoolBytesRemaining)}
            </Text>
            {audience === 'teacher' && typeof quota.teacherBytesUsed === 'number' ? (
              <Text style={[Typography.meta, styles.quotaHint]}>
                Your downloads this month: {formatBytes(quota.teacherBytesUsed)}
              </Text>
            ) : null}
            {!quota.canDownloadMore && quota.downloadsEnabled !== false ? (
              <Text style={[Typography.meta, styles.quotaWarn]}>
                Your quota is full — new downloads blocked until next month.
              </Text>
            ) : null}
            {audience === 'student' ? (
              <Text style={[Typography.meta, styles.quotaHint]}>
                Each student gets their own monthly GB allowance.
              </Text>
            ) : null}
          </View>
        ) : null}

        {catalogError ? (
          <View style={styles.errorBanner}>
            <Ionicons name="cloud-offline-outline" size={18} color="#b91c1c" />
            <Text style={styles.errorBannerText}>{catalogError}</Text>
          </View>
        ) : null}

        <TextInput
          style={[Styles.input, searchFocused && Styles.inputFocused, styles.search]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search videos…"
          placeholderTextColor={Colors.muted}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
        />

        <View style={styles.tabs}>
          <Pressable
            style={[styles.tab, tab === 'browse' && styles.tabActive]}
            onPress={() => setTab('browse')}
          >
            <Text style={[styles.tabText, tab === 'browse' && styles.tabTextActive]}>Browse</Text>
          </Pressable>
          <Pressable
            style={[styles.tab, tab === 'downloads' && styles.tabActive]}
            onPress={() => setTab('downloads')}
          >
            <Text style={[styles.tabText, tab === 'downloads' && styles.tabTextActive]}>
              Downloads ({offline.length})
            </Text>
          </Pressable>
        </View>
      </View>
    ),
    [audience, catalogError, listTopPad, offline.length, query, quota, searchFocused, tab],
  );

  if (loading) {
    return <LoadingView label="Loading Viswam OTT…" icon="tv-outline" />;
  }

  return (
    <View style={styles.root}>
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
            onClose={() => setStreaming(null)}
            onPlaybackStarted={() => {
              void confirmOttStreamStart(streaming.contentId, audience);
            }}
          />
        </View>
      ) : null}
      <FlatList<OttListItem>
        style={styles.listFlex}
        data={listData}
        keyExtractor={(item) => ('contentId' in item ? item.contentId : String(item._id))}
        contentContainerStyle={[styles.list, { paddingBottom: listBottomPad }]}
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
        }
        renderItem={({ item }) => {
          if (tab === 'downloads' && 'contentId' in item) {
            const off = item;
            return (
              <View style={styles.videoCard}>
                <View style={styles.thumb}>
                  <Ionicons name="film-outline" size={28} color={Colors.muted} />
                </View>
                <View style={styles.videoBody}>
                  <Text style={styles.videoTitle} numberOfLines={2}>
                    {off.title}
                  </Text>
                  <Text style={Typography.meta}>{formatBytes(off.bytes)}</Text>
                  <Pressable
                    style={Styles.btnPrimary}
                    onPress={() => void playOffline(off)}
                  >
                    <Text style={Styles.btnPrimaryText}>Play offline</Text>
                  </Pressable>
                </View>
              </View>
            );
          }
          const vid = item as OttCatalogItem;
          const id = String(vid._id);
          const saved = offlineIds.has(id);
          const isNew = !saved;
          return (
            <View style={styles.videoCard}>
              <View style={styles.thumb}>
                <Ionicons name="play-circle-outline" size={32} color={Colors.primary} />
                {isNew ? (
                  <View style={styles.newBadge}>
                    <Text style={styles.newBadgeText}>NEW</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.videoBody}>
                <Text style={styles.videoTitle} numberOfLines={2}>
                  {vid.title || 'Untitled'}
                </Text>
                <Text style={Typography.meta}>
                  {vid.subjectName ? `${vid.subjectName} · ` : ''}Class {vid.classNumber || '—'}
                  {vid.size ? ` · ${formatBytes(vid.size)}` : ''}
                </Text>
                <View style={styles.actionRow}>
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
                    <Pressable
                      style={[
                        Styles.btnPrimary,
                        styles.actionBtn,
                        saved && styles.btnSaved,
                        (quota?.canDownloadMore === false) && !saved && styles.btnDisabled,
                      ]}
                      disabled={busyId === id}
                      onPress={() => void startDownload(vid)}
                    >
                      {busyId === id && showStream ? null : busyId === id ? (
                        <ActivityIndicator color={Colors.primaryForeground} />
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
                  ) : null}
                </View>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0, backgroundColor: Colors.background },
  listFlex: { flex: 1 },
  headerBar: {
    ...Styles.headerBar,
    paddingBottom: 12,
  },
  quotaCard: {
    ...Styles.cardSubtle,
    marginHorizontal: Layout.screenPadding,
    marginBottom: 12,
  },
  quotaTitle: {
    ...Typography.sectionTitle,
    fontSize: 16,
    marginBottom: 6,
  },
  quotaHint: { marginTop: 4 },
  quotaWarn: { marginTop: 6, color: '#b91c1c', fontWeight: '600' },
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
  tabText: { fontWeight: '600', fontSize: 13, color: Colors.textSecondary },
  tabTextActive: { color: Colors.primaryForeground },
  playerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
    backgroundColor: '#000',
  },
  list: { paddingHorizontal: Layout.screenPadding, flexGrow: 1 },
  videoCard: {
    ...Styles.card,
    flexDirection: 'row',
    gap: 14,
    marginBottom: 12,
    padding: 14,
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
  actionRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: { flex: 1, minWidth: 120 },
  streamBtn: { backgroundColor: '#0d9488' },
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
