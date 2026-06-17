import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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
import { useFocusEffect, useRouter } from 'expo-router';
import { OttOfflineVideoPlayer } from '@/src/components/ott/OttOfflineVideoPlayer';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { LoadingView } from '@/src/components/LoadingView';
import { useHideRoleTabBar } from '@/src/navigation/tabBarVisibility';
import { useAuth } from '@/src/lib/auth';
import { isDeviceOnline } from '@/src/lib/network-status';
import {
  formatBytes,
  getOfflineFile,
  listOfflineFiles,
  removeOfflineOtt,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import { normalizeOttAccountId, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import type { OttAudience } from '@/src/lib/ott-api';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { restorePortraitAfterPlayback } from '@/src/lib/app-orientation';

type Props = {
  audience: Extract<OttAudience, 'admin' | 'teacher'>;
};

function formatDownloadedAt(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return '';
  }
}

/** Offline-only library — no API calls; works without internet. */
export function OttDownloadsLibrary({ audience }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const offlineScope = useMemo<OttOfflineStorageScope>(
    () => resolveOttOfflineScope(audience, normalizeOttAccountId(user)),
    [audience, user],
  );

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const [query, setQuery] = useState('');
  const [files, setFiles] = useState<OfflineOttFile[]>([]);
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);

  useHideRoleTabBar(!!playing);

  const loadLocal = useCallback(async () => {
    const rows = await listOfflineFiles(offlineScope);
    setFiles(rows);
    return rows;
  }, [offlineScope]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadLocal();
      const reachable = await isDeviceOnline();
      setOnline(reachable);
    } finally {
      setRefreshing(false);
    }
  }, [loadLocal]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        await loadLocal();
        setOnline(await isDeviceOnline());
      } finally {
        setLoading(false);
      }
    })();
  }, [loadLocal]);

  useFocusEffect(
    useCallback(() => {
      void loadLocal();
    }, [loadLocal]),
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.title.toLowerCase().includes(q));
  }, [files, query]);

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + (f.bytes || 0), 0),
    [files],
  );

  const closePlayback = useCallback(() => {
    void restorePortraitAfterPlayback();
    setPlaying(null);
  }, []);

  const playFile = useCallback(
    async (item: OfflineOttFile) => {
      const verified = await getOfflineFile(item.contentId, offlineScope);
      if (!verified?.localUri) {
        Alert.alert('File missing', 'This download is no longer on the device. Remove it and download again when online.');
        await loadLocal();
        return;
      }
      setPlaying(verified);
    },
    [loadLocal, offlineScope],
  );

  const deleteFile = useCallback(
    (item: OfflineOttFile) => {
      Alert.alert('Remove download?', `Delete "${item.title}" from this device?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              if (playing?.contentId === item.contentId) closePlayback();
              await removeOfflineOtt(item.contentId, offlineScope);
              await loadLocal();
            })();
          },
        },
      ]);
    },
    [closePlayback, loadLocal, offlineScope, playing?.contentId],
  );

  const goBrowseOtt = () => {
    router.push(audience === 'admin' ? '/admin/ott' : '/teacher/ott');
  };

  const listBottomPad = 24 + Math.max(insets.bottom, 8);

  if (loading) {
    return <LoadingView label="Loading your downloads…" icon="download-outline" />;
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.contentId}
        contentContainerStyle={[styles.listContent, { paddingBottom: listBottomPad }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        ListHeaderComponent={
          <View style={[styles.header, { paddingTop: Math.max(insets.top, 8) + 8 }]}>
            <View style={styles.titleRow}>
              <Ionicons name="download" size={28} color={Colors.primary} />
              <Text style={styles.title}>My downloads</Text>
            </View>
            <Text style={styles.subtitle}>
              Saved on this device — play anytime without Wi‑Fi or mobile data.
            </Text>

            {online === false ? (
              <View style={styles.offlineBanner}>
                <Ionicons name="cloud-offline-outline" size={20} color="#0f766e" />
                <Text style={styles.offlineBannerText}>
                  You're offline. Only your downloads are available.
                </Text>
              </View>
            ) : null}

            {files.length > 0 ? (
              <Text style={styles.meta}>
                {files.length} video{files.length === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytes(totalBytes)} on device` : ''}
              </Text>
            ) : null}

            {files.length > 0 ? (
              <TextInput
                style={[Styles.input, styles.search]}
                value={query}
                onChangeText={setQuery}
                placeholder="Search downloads"
                placeholderTextColor={Colors.muted}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="film-outline" size={48} color={Colors.muted} />
            <Text style={styles.emptyTitle}>No downloads yet</Text>
            <Text style={styles.emptyText}>
              {online === false
                ? 'Connect to the internet once to download videos from OTT. After that, watch them here without a network.'
                : 'Open OTT, tap Download on a video, and it will appear here for offline viewing.'}
            </Text>
            {online !== false ? (
              <Pressable style={[Styles.btnPrimary, styles.browseBtn]} onPress={goBrowseOtt}>
                <Text style={Styles.btnPrimaryText}>Browse OTT</Text>
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const savedOn = formatDownloadedAt(item.downloadedAt);
          return (
            <View style={styles.card}>
              <Pressable
                style={styles.thumb}
                onPress={() => void playFile(item)}
                accessibilityRole="button"
                accessibilityLabel={`Play ${item.title}`}
              >
                <Ionicons name="play-circle" size={36} color={Colors.primary} />
              </Pressable>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={Typography.meta}>
                  {item.bytes ? formatBytes(item.bytes) : 'Saved locally'}
                  {savedOn ? ` · ${savedOn}` : ''}
                </Text>
                <View style={styles.cardActions}>
                  <Pressable
                    style={[Styles.btnPrimary, styles.playBtn]}
                    onPress={() => void playFile(item)}
                  >
                    <Ionicons name="play" size={16} color={Colors.primaryForeground} />
                    <Text style={Styles.btnPrimaryText}>Play</Text>
                  </Pressable>
                  <Pressable
                    style={styles.deleteBtn}
                    onPress={() => deleteFile(item)}
                    accessibilityLabel={`Delete ${item.title}`}
                  >
                    <Ionicons name="trash-outline" size={18} color="#b91c1c" />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
      />

      <OttPlaybackModal visible={!!playing} onClose={closePlayback}>
        {playing ? (
          <OttOfflineVideoPlayer file={playing} onClose={closePlayback} screenProtectionEnabled={false} />
        ) : null}
      </OttPlaybackModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  listContent: { paddingHorizontal: Layout.screenPadding, flexGrow: 1 },
  header: { paddingBottom: 12, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.text },
  subtitle: { fontSize: 14, lineHeight: 20, color: Colors.muted },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
  },
  offlineBannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#0f766e', fontWeight: '600' },
  meta: { fontSize: 12, color: Colors.muted, fontWeight: '600' },
  search: { marginTop: 4 },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 16,
    gap: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.text },
  emptyText: { fontSize: 14, lineHeight: 21, color: Colors.muted, textAlign: 'center' },
  browseBtn: { marginTop: 8, paddingHorizontal: 24 },
  card: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: 12,
    backgroundColor: 'rgba(11, 31, 58, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, minWidth: 0, gap: 6 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 0,
  },
  deleteBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
  },
});
