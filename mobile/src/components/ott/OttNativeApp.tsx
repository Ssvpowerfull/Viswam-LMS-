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
import { SafeAreaView } from 'react-native-safe-area-context';
import { Video, ResizeMode } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { useOttScreenProtection } from '@/src/hooks/useOttScreenProtection';
import {
  confirmOttDownload,
  fetchOttCatalogMobile,
  fetchOttQuota,
  getAdminOttDirectDownloadUrl,
  requestOttDownload,
  type OttAudience,
  type OttCatalogItem,
  type OttQuotaStatus,
} from '@/src/lib/ott-api';
import {
  downloadOttToDevice,
  formatBytes,
  getOfflineFile,
  listOfflineFiles,
  type OfflineOttFile,
} from '@/src/lib/ott-offline';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';

type Tab = 'browse' | 'downloads';

type Props = { audience?: OttAudience };

/** Download-only OTT — classical light UI, no streaming from the network. */
export function OttNativeApp({ audience = 'student' }: Props) {
  const offlineScope = audience === 'admin' ? 'admin' : 'student';
  useOttScreenProtection(true);
  const [tab, setTab] = useState<Tab>('browse');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [catalog, setCatalog] = useState<OttCatalogItem[]>([]);
  const [offline, setOffline] = useState<OfflineOttFile[]>([]);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);

  const load = useCallback(async () => {
    const [items, q, local] = await Promise.all([
      fetchOttCatalogMobile(audience),
      fetchOttQuota(audience),
      listOfflineFiles(offlineScope),
    ]);
    setCatalog(items);
    setQuota(q);
    setOffline(local);
    setLoading(false);
    setRefreshing(false);
  }, [audience, offlineScope]);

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
      if (local) setPlaying(local);
      return;
    }

    if (audience === 'admin') {
      const url = getAdminOttDirectDownloadUrl(item);
      if (!url) {
        Alert.alert('Unavailable', 'This video has no file URL.');
        return;
      }
      setBusyId(id);
      try {
        const local = await downloadOttToDevice(id, url, item.title || 'Video', offlineScope);
        await load();
        setPlaying(local);
      } catch (e: unknown) {
        Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (!quota?.canDownloadMore) {
      Alert.alert('Quota reached', 'Monthly download limit reached. Try again next month.');
      return;
    }
    setBusyId(id);
    try {
      const res = await requestOttDownload(id);
      const body = res.data as {
        success?: boolean;
        data?: { downloadUrl?: string; bytes?: number };
        message?: string;
      };
      const payload = body?.data ?? body;
      const downloadUrl = payload?.downloadUrl;
      if (!res.ok || !downloadUrl) {
        Alert.alert('Download blocked', res.message || body?.message || 'Not allowed');
        return;
      }
      const url = downloadUrl;
      const title = item.title || 'Video';
      const local = await downloadOttToDevice(id, url, title, offlineScope);
      const info = await FileSystem.getInfoAsync(local.localUri);
      const bytes =
        info.exists && 'size' in info && typeof info.size === 'number'
          ? info.size
          : payload?.bytes || 0;
      await confirmOttDownload(id, bytes);
      await load();
      Alert.alert('Downloaded', 'Saved for offline viewing. This download cannot be removed.');
    } catch (e: unknown) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingView label="Loading Viswam OTT…" />;

  if (playing) {
    return (
      <SafeAreaView style={styles.playerRoot} edges={['top', 'bottom']}>
        <View style={styles.playerHeader}>
          <Pressable onPress={() => setPlaying(null)} hitSlop={8} style={styles.playerBackBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.primaryForeground} />
          </Pressable>
          <Text style={styles.playerHeaderTitle} numberOfLines={1}>
            Now playing
          </Text>
        </View>
        <Video
          source={{ uri: playing.localUri }}
          style={styles.player}
          useNativeControls
          resizeMode={ResizeMode.CONTAIN}
        />
        <View style={styles.playerMeta}>
          <Text style={styles.playerTitle}>{playing.title}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>OFFLINE</Text>
          </View>
          <Text style={Typography.meta}>
            Offline only · screenshots & screen recording blocked on this screen
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const listData = tab === 'browse' ? filteredCatalog : offline;

  return (
    <View style={styles.root}>
      <View style={styles.headerBar}>
        <Text style={Typography.brand}>Viswam OTT</Text>
        <Text style={Typography.meta}>
          {audience === 'admin'
            ? 'Download to verify — no online streaming'
            : 'Download to watch offline — streaming not available'}
        </Text>
      </View>

      {audience === 'admin' ? <AdminOttGbPanel /> : null}

      {quota ? (
        <View style={styles.quotaCard}>
          <Text style={styles.quotaTitle}>Monthly download quota</Text>
          <Text style={Typography.meta}>
            School: {formatBytes(quota.schoolBytesUsed)} / {quota.schoolMonthlyDownloadGB} GB
          </Text>
          {audience === 'student' && quota.studentMonthlyDownloadGB != null ? (
            <Text style={[Typography.meta, { marginTop: 4 }]}>
              You: {formatBytes(quota.studentBytesUsed)} / {quota.studentMonthlyDownloadGB} GB
            </Text>
          ) : null}
          {audience === 'admin' ? (
            <Text style={[Typography.meta, { marginTop: 4 }]}>
              Quota is set by super admin · contact platform to change limit
            </Text>
          ) : null}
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

      <FlatList
        data={listData as OttCatalogItem[] | OfflineOttFile[]}
        keyExtractor={(item) => ('contentId' in item ? item.contentId : String(item._id))}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={Colors.primary}
          />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {tab === 'browse' ? 'No videos for your class yet.' : 'No downloads yet.'}
          </Text>
        }
        renderItem={({ item }) => {
          if (tab === 'downloads' && 'localUri' in item) {
            const off = item as OfflineOttFile;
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
                  <Pressable style={Styles.btnPrimary} onPress={() => setPlaying(off)}>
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
                <Text style={Typography.meta}>Class {vid.classNumber || '—'}</Text>
                <Pressable
                  style={[Styles.btnPrimary, saved && styles.btnSaved]}
                  disabled={busyId === id}
                  onPress={() => void startDownload(vid)}
                >
                  {busyId === id ? (
                    <ActivityIndicator color={Colors.primaryForeground} />
                  ) : (
                    <Text style={Styles.btnPrimaryText}>
                      {saved ? 'Watch offline' : 'Download'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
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
  list: { paddingHorizontal: Layout.screenPadding, paddingBottom: 48 },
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
  playerRoot: { flex: 1, backgroundColor: Colors.background },
  playerHeader: {
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  playerBackBtn: { padding: 4 },
  playerHeaderTitle: {
    flex: 1,
    color: Colors.primaryForeground,
    fontWeight: '600',
    fontSize: 17,
  },
  player: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
  },
  playerMeta: {
    padding: Layout.screenPadding,
    gap: 8,
  },
  playerTitle: {
    ...Typography.screenTitle,
    fontSize: 20,
  },
  badge: Styles.badge,
  badgeText: Styles.badgeText,
});
