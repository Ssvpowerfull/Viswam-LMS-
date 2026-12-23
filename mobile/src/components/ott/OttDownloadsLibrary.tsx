import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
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
  cancelOttDownload,
  formatBytes,
  getOfflineFile,
  listActiveOttDownloads,
  listPendingOttDownloads,
  listOfflineFiles,
  OTT_OFFLINE_UNINSTALL_WARNING,
  removeOfflineOtt,
  resolveOfflineDisplayTitle,
  resumeParkedOttDownloads,
  subscribeOttDownloadProgress,
  subscribeOttOfflineIndexChanged,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import {
  normalizeOttAccountId,
  resolveOttAccountIdAsync,
  resolveOttOfflineScope,
} from '@/src/lib/ott-offline-scope';
import { fetchOttQuota, type OttAudience } from '@/src/lib/ott-api';
import { resolveAllowCasting } from '@/src/lib/ott-cast-policy';
import { openPathsBrowse } from '@/src/lib/paths-navigation';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { OfflineDownloadsRefineCard, type DownloadsSortKey } from '@/src/components/ott/OfflineDownloadsRefineCard';
import { OttActiveDownloadsBanner } from '@/src/components/ott/OttActiveDownloadsBanner';
import { beginLandscapePlayback, restorePortraitAfterPlayback } from '@/src/lib/app-orientation';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

type Props = {
  audience: OttAudience;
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

function sortDownloads(files: OfflineOttFile[], sortBy: DownloadsSortKey): OfflineOttFile[] {
  const rows = [...files];
  rows.sort((a, b) => {
    switch (sortBy) {
      case 'oldest':
        return a.downloadedAt.localeCompare(b.downloadedAt);
      case 'title-asc':
        return a.title.localeCompare(b.title);
      case 'title-desc':
        return b.title.localeCompare(a.title);
      case 'size-desc':
        return (b.bytes || 0) - (a.bytes || 0);
      case 'size-asc':
        return (a.bytes || 0) - (b.bytes || 0);
      case 'newest':
      default:
        return b.downloadedAt.localeCompare(a.downloadedAt);
    }
  });
  return rows;
}

/** Local downloads library; refreshes playback policy when online. */
export function OttDownloadsLibrary({ audience }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { colors, isDark } = useAppAppearance();
  const { isTv, isLandscape, contentMaxWidth, screenPadding } = useDeviceFormFactor();
  const tabBarBottomInset = useTabBarBottomInset();
  const [offlineScope, setOfflineScope] = useState<OttOfflineStorageScope>(() =>
    resolveOttOfflineScope(audience, normalizeOttAccountId(user)),
  );
  const [scopeReady, setScopeReady] = useState(() => Boolean(normalizeOttAccountId(user)));

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<DownloadsSortKey>('newest');
  const [filterProduct, setFilterProduct] = useState('all');
  const [filterClass, setFilterClass] = useState('all');
  const [filterSubject, setFilterSubject] = useState('all');
  const [files, setFiles] = useState<OfflineOttFile[]>([]);
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  /** Cached from quota when online; defaults ON when offline (fail-closed). */
  const [screenProtectionOn, setScreenProtectionOn] = useState(true);
  const [castingAllowed, setCastingAllowed] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [downloadProgress, setDownloadProgress] = useState<
    Record<string, { title: string; percent: number; bytesWritten?: number; bytesExpected?: number }>
  >({});

  useHideRoleTabBar(!!playing);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const accountId = await resolveOttAccountIdAsync(user);
      if (cancelled) return;
      setOfflineScope(resolveOttOfflineScope(audience, accountId));
      setScopeReady(Boolean(accountId));
    })();
    return () => {
      cancelled = true;
    };
  }, [audience, user]);

  const loadLocal = useCallback(async () => {
    if (!String(offlineScope).includes(':')) {
      setFiles([]);
      return [];
    }
    void resumeParkedOttDownloads(offlineScope);
    const [rows, pending] = await Promise.all([
      listOfflineFiles(offlineScope),
      listPendingOttDownloads(offlineScope),
    ]);
    setFiles(rows);
    const active = listActiveOttDownloads(offlineScope);
    const activeIds = new Set(active.map((r) => r.contentId));
    const finishedIds = new Set(rows.map((r) => r.contentId));
    setDownloadProgress((prev) => {
      // Rebuild from live transfers only — never keep stale 100% rows after finalize.
      const next: typeof prev = {};
      for (const row of [...pending, ...active]) {
        // Library already has this video and native transfer is gone → not "downloading".
        if (finishedIds.has(row.contentId) && !activeIds.has(row.contentId)) {
          continue;
        }
        const prior = prev[row.contentId];
        const bytesWritten = Math.max(prior?.bytesWritten || 0, row.bytesWritten || 0);
        const bytesExpected = Math.max(prior?.bytesExpected || 0, row.bytesExpected || 0);
        const fromBytes =
          bytesExpected > 0
            ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
            : 0;
        const percent = Math.max(prior?.percent || 0, row.percent || 0, fromBytes);
        next[row.contentId] = {
          title: row.title,
          percent,
          bytesWritten,
          bytesExpected,
        };
      }
      return next;
    });
    return rows;
  }, [offlineScope]);

  const refreshQuotaPolicy = useCallback(async () => {
    const reachable = await isDeviceOnline();
    setOnline(reachable);
    if (!reachable) return;
    const q = await fetchOttQuota(audience).catch(() => null);
    if (q) {
      const protectionOn = q.screenProtectionEnabled !== false;
      setScreenProtectionOn(protectionOn);
      setCastingAllowed(resolveAllowCasting(q.allowCastingEnabled, protectionOn));
    }
  }, [audience]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadLocal();
      await refreshQuotaPolicy();
    } finally {
      setRefreshing(false);
    }
  }, [loadLocal, refreshQuotaPolicy]);

  useEffect(() => {
    if (!scopeReady) return;
    void (async () => {
      setLoading(true);
      try {
        await loadLocal();
        await refreshQuotaPolicy();
      } finally {
        setLoading(false);
      }
    })();
  }, [loadLocal, refreshQuotaPolicy, scopeReady]);

  useFocusEffect(
    useCallback(() => {
      if (!scopeReady) return;
      void loadLocal();
      void refreshQuotaPolicy();
    }, [loadLocal, refreshQuotaPolicy, scopeReady]),
  );

  useEffect(() => {
    const unsubProgress = subscribeOttDownloadProgress((event) => {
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
            [event.contentId]: {
              title: event.title || prior?.title || 'Video',
              percent,
              bytesWritten,
              bytesExpected,
            },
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
        void loadLocal();
      }
    });

    const unsubIndex = subscribeOttOfflineIndexChanged((scope) => {
      if (String(scope) !== String(offlineScope)) return;
      void loadLocal();
    });

    return () => {
      unsubProgress();
      unsubIndex();
    };
  }, [loadLocal, offlineScope]);

  const activeDownloads = useMemo(() => {
    const finishedIds = new Set(files.map((f) => f.contentId));
    return Object.entries(downloadProgress)
      .filter(([id, row]) => {
        // Stuck 100% after save finished — hide from banner, show in library instead.
        if (finishedIds.has(id) && (row.percent || 0) >= 100) return false;
        return true;
      })
      .map(([id, row]) => ({
        id,
        title: row.title || 'Video',
        percent: row.percent,
        bytesWritten: row.bytesWritten,
        bytesExpected: row.bytesExpected,
      }));
  }, [downloadProgress, files]);

  const productOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) if (f.productCode?.trim()) set.add(f.productCode.trim());
    return [...set].sort();
  }, [files]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) if (f.classNumber?.trim()) set.add(f.classNumber.trim());
    return [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [files]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) {
      if (filterClass !== 'all' && String(f.classNumber || '') !== filterClass) continue;
      const name = (f.subjectName || '').trim();
      if (name) set.add(name);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [files, filterClass]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Hide only truly in-flight rows — 100% + saved must still appear as Play.
    let rows = files.filter((f) => {
      const progress = downloadProgress[f.contentId];
      if (!progress) return true;
      if ((progress.percent || 0) >= 100) return true;
      return false;
    });
    if (filterProduct !== 'all') {
      rows = rows.filter((f) => (f.productCode || '').toUpperCase() === filterProduct.toUpperCase());
    }
    if (filterClass !== 'all') {
      rows = rows.filter((f) => String(f.classNumber || '') === filterClass);
    }
    if (filterSubject !== 'all') {
      rows = rows.filter((f) => (f.subjectName || '').trim() === filterSubject);
    }
    if (q) {
      rows = rows.filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          (f.subjectName || '').toLowerCase().includes(q) ||
          (f.productCode || '').toLowerCase().includes(q),
      );
    }
    return sortDownloads(rows, sortBy);
  }, [files, query, sortBy, filterProduct, filterClass, filterSubject, downloadProgress]);

  useEffect(() => {
    setFilterSubject('all');
  }, [filterClass]);

  useEffect(() => {
    setFilterClass('all');
    setFilterSubject('all');
  }, [filterProduct]);

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + (f.bytes || 0), 0),
    [files],
  );

  useEffect(() => {
    if (files.length === 0) {
      setSelecting(false);
      setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    const visible = new Set(filtered.map((f) => f.contentId));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [files.length, filtered]);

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
      void beginLandscapePlayback();
      setPlaying(verified);
    },
    [loadLocal, offlineScope],
  );

  const exitSelectMode = useCallback(() => {
    setSelecting(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelect = useCallback((contentId: string) => {
    setSelecting(true);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(contentId)) next.delete(contentId);
      else next.add(contentId);
      return next;
    });
  }, []);

  const enterSelectMode = useCallback((contentId?: string) => {
    setSelecting(true);
    if (contentId) setSelectedIds(new Set([contentId]));
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelecting(true);
    setSelectedIds(new Set(filtered.map((f) => f.contentId)));
  }, [filtered]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const deleteFile = useCallback(
    (item: OfflineOttFile) => {
      Alert.alert('Remove download?', `Delete "${resolveOfflineDisplayTitle(item.title, item.contentId)}" from this device?`, [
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

  const deleteSelected = useCallback(() => {
    const items = filtered.filter((f) => selectedIds.has(f.contentId));
    if (items.length === 0) return;
    const title = items.length === 1 ? 'Remove download?' : 'Remove downloads?';
    const message =
      items.length === 1
        ? `Delete "${resolveOfflineDisplayTitle(items[0].title, items[0].contentId)}" from this device?`
        : `Delete ${items.length} videos from this device?`;
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            const ids = items.map((item) => item.contentId);
            if (playing && ids.includes(playing.contentId)) closePlayback();
            for (const id of ids) {
              await removeOfflineOtt(id, offlineScope);
            }
            exitSelectMode();
            await loadLocal();
          })();
        },
      },
    ]);
  }, [closePlayback, exitSelectMode, filtered, loadLocal, offlineScope, playing, selectedIds]);

  const goBrowseOtt = () => {
    openPathsBrowse(router, audience);
  };

  const listBottomPad = tabBarBottomInset + (isTv ? 32 : 24);
  const listColumns = isTv && isLandscape ? 2 : 1;
  const horizontalPad = isTv || contentMaxWidth ? screenPadding : Layout.screenPadding;

  const themed = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        title: { fontSize: 22, fontWeight: '800', color: colors.text },
        subtitle: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
        uninstallNote: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 8,
          padding: 12,
          borderRadius: 12,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        uninstallNoteText: {
          flex: 1,
          fontSize: 12,
          lineHeight: 17,
          color: colors.textMuted,
          fontWeight: '500',
        },
        meta: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
        offlineBanner: {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 10,
          padding: 12,
          borderRadius: 12,
          backgroundColor: colors.accentMuted,
          borderWidth: 1,
          borderColor: colors.chipActiveBorder,
        },
        offlineBannerText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.accent, fontWeight: '600' },
        search: {
          marginTop: 4,
          backgroundColor: colors.inputBg,
          borderColor: colors.inputBorder,
          color: colors.text,
        },
        emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
        emptyText: { fontSize: 14, lineHeight: 21, color: colors.textMuted, textAlign: 'center' },
        selectToggle: {
          marginLeft: 'auto',
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        },
        selectToggleText: { fontSize: 13, fontWeight: '700', color: colors.accent },
        selectBar: {
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          padding: 10,
          borderRadius: 12,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.chipActiveBorder,
        },
        selectBarMeta: { flex: 1, minWidth: 80, fontSize: 13, fontWeight: '700', color: colors.text },
        selectBarBtn: {
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
        },
        selectBarBtnText: { fontSize: 13, fontWeight: '700', color: colors.text },
        selectBarDelete: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 10,
          backgroundColor: 'rgba(248, 113, 113, 0.12)',
          borderWidth: 1,
          borderColor: 'rgba(248, 113, 113, 0.35)',
        },
        selectBarDeleteText: { fontSize: 13, fontWeight: '700', color: colors.danger },
        checkbox: {
          width: 26,
          height: 26,
          borderRadius: 8,
          alignItems: 'center',
          justifyContent: 'center',
          alignSelf: listColumns > 1 ? 'flex-start' : 'center',
        },
        card: {
          flexDirection: listColumns > 1 ? 'column' : 'row',
          gap: 12,
          padding: isTv ? 16 : 12,
          marginBottom: 12,
          borderRadius: 14,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        },
        cardSelected: {
          borderColor: colors.chipActiveBorder,
          backgroundColor: colors.accentMuted,
        },
        thumb: {
          width: listColumns > 1 ? '100%' : 88,
          height: listColumns > 1 ? 120 : 88,
          borderRadius: 12,
          backgroundColor: colors.chipBg,
          alignItems: 'center',
          justifyContent: 'center',
        },
        cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
        playBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 16,
          paddingVertical: 8,
          minHeight: 0,
          borderRadius: 10,
          backgroundColor: colors.accent,
        },
        playBtnText: { fontSize: 14, fontWeight: '700', color: colors.accentOnAccent },
        deleteBtn: {
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(248, 113, 113, 0.12)',
          borderWidth: 1,
          borderColor: 'rgba(248, 113, 113, 0.35)',
        },
        browseBtn: {
          marginTop: 8,
          paddingHorizontal: 24,
          paddingVertical: 14,
          borderRadius: 12,
          backgroundColor: colors.accent,
          alignItems: 'center',
        },
        browseBtnText: { fontSize: 15, fontWeight: '700', color: colors.accentOnAccent },
      }),
    [colors, isTv, listColumns],
  );

  if (loading || !scopeReady) {
    return <LoadingView label="Loading your downloads…" icon="download-outline" />;
  }

  return (
    <View style={themed.root}>
      <FlatList
        data={filtered}
        extraData={{ downloadProgress, selecting, selectedIds }}
        key={`downloads-${listColumns}`}
        numColumns={listColumns}
        keyExtractor={(item) => item.contentId}
        columnWrapperStyle={listColumns > 1 ? styles.columnWrap : undefined}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingHorizontal: horizontalPad,
            paddingBottom: listBottomPad,
            maxWidth: contentMaxWidth,
            alignSelf: contentMaxWidth ? 'center' : undefined,
            width: contentMaxWidth ? '100%' : undefined,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={[styles.header, { paddingTop: Math.max(insets.top, 8) + 8 }]}>
            <View style={styles.titleRow}>
              <Ionicons name="download" size={28} color={colors.accent} />
              <Text style={[themed.title, styles.titleFlex]}>My downloads</Text>
              {files.length > 0 && !selecting ? (
                <Pressable
                  style={themed.selectToggle}
                  onPress={() => enterSelectMode()}
                  accessibilityRole="button"
                  accessibilityLabel="Select downloads"
                >
                  <Text style={themed.selectToggleText}>Select</Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={themed.subtitle}>
              Saved on this device — play anytime without Wi‑Fi or mobile data.
            </Text>
            <View style={themed.uninstallNote}>
              <Ionicons name="information-circle-outline" size={18} color={colors.accent} />
              <Text style={themed.uninstallNoteText}>{OTT_OFFLINE_UNINSTALL_WARNING}</Text>
            </View>

            {activeDownloads.length > 0 ? (
              <OttActiveDownloadsBanner
                items={activeDownloads}
                onCancel={(contentId) => {
                  void cancelOttDownload(contentId, offlineScope);
                  setDownloadProgress((prev) => {
                    if (!prev[contentId]) return prev;
                    const next = { ...prev };
                    delete next[contentId];
                    return next;
                  });
                }}
              />
            ) : null}

            {online === false ? (
              <View style={themed.offlineBanner}>
                <Ionicons name="cloud-offline-outline" size={20} color={colors.accent} />
                <Text style={themed.offlineBannerText}>
                  You're offline. Only your downloads are available.
                </Text>
              </View>
            ) : null}

            {files.length > 0 ? (
              <Text style={themed.meta}>
                {files.length} video{files.length === 1 ? '' : 's'} saved on this device
                {totalBytes > 0 ? ` · ${formatBytes(totalBytes)} local storage` : ''}
                {'\n'}Account download quota is shared across all your devices (see Account → Data usage).
              </Text>
            ) : null}

            {selecting ? (
              <View style={themed.selectBar}>
                <Pressable
                  style={themed.selectBarBtn}
                  onPress={exitSelectMode}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel selection"
                >
                  <Text style={themed.selectBarBtnText}>Cancel</Text>
                </Pressable>
                <Text style={themed.selectBarMeta}>
                  {selectedIds.size} selected
                </Text>
                <Pressable
                  style={themed.selectBarBtn}
                  onPress={
                    filtered.length > 0 && filtered.every((f) => selectedIds.has(f.contentId))
                      ? clearSelection
                      : selectAllVisible
                  }
                  accessibilityRole="button"
                  accessibilityLabel={
                    filtered.length > 0 && filtered.every((f) => selectedIds.has(f.contentId))
                      ? 'Clear selection'
                      : 'Select all downloads'
                  }
                >
                  <Text style={themed.selectBarBtnText}>
                    {filtered.length > 0 && filtered.every((f) => selectedIds.has(f.contentId))
                      ? 'Clear'
                      : 'Select all'}
                  </Text>
                </Pressable>
                <Pressable
                  style={[themed.selectBarDelete, selectedIds.size === 0 && { opacity: 0.45 }]}
                  onPress={deleteSelected}
                  disabled={selectedIds.size === 0}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${selectedIds.size} selected downloads`}
                >
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={themed.selectBarDeleteText}>Delete</Text>
                </Pressable>
              </View>
            ) : null}

            {files.length > 0 ? (
              <>
                <OfflineDownloadsRefineCard
                  variant={isDark ? 'dark' : 'light'}
                  layout={isTv ? 'tv' : 'phone'}
                  productOptions={productOptions}
                  classOptions={classOptions}
                  subjectOptions={subjectOptions}
                  selectedProduct={filterProduct}
                  selectedClass={filterClass}
                  selectedSubject={filterSubject}
                  sortBy={sortBy}
                  onProductChange={setFilterProduct}
                  onClassChange={setFilterClass}
                  onSubjectChange={setFilterSubject}
                  onSortChange={setSortBy}
                />

                <TextInput
                  style={[Styles.input, themed.search]}
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search downloads"
                  placeholderTextColor={colors.textMuted}
                />
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          activeDownloads.length > 0 ? (
            <View style={styles.emptyBox}>
              <Text style={themed.emptyText}>
                Downloads in progress will appear in your library when they finish.
              </Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="film-outline" size={48} color={colors.textMuted} />
              <Text style={themed.emptyTitle}>No downloads yet</Text>
              <Text style={themed.emptyText}>
                {online === false
                  ? 'Connect to the internet once to download videos from OTT. After that, watch them here without a network.'
                  : 'Open My Classes, tap Download on a video, and it will appear here for offline viewing.'}
              </Text>
              {online !== false ? (
                <Pressable style={themed.browseBtn} onPress={goBrowseOtt}>
                  <Text style={themed.browseBtnText}>Browse programs</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        renderItem={({ item }) => {
          const savedOn = formatDownloadedAt(item.downloadedAt);
          const displayTitle = resolveOfflineDisplayTitle(item.title, item.contentId, 'Video');
          const selected = selectedIds.has(item.contentId);
          return (
            <Pressable
              style={[
                themed.card,
                listColumns > 1 && styles.cardGrid,
                selected && themed.cardSelected,
              ]}
              onPress={() => {
                if (selecting) toggleSelect(item.contentId);
              }}
              onLongPress={() => {
                if (selecting) toggleSelect(item.contentId);
                else enterSelectMode(item.contentId);
              }}
              delayLongPress={400}
              accessibilityRole={selecting ? 'checkbox' : undefined}
              accessibilityState={selecting ? { checked: selected } : undefined}
              accessibilityLabel={
                selecting
                  ? `${selected ? 'Deselect' : 'Select'} ${displayTitle}`
                  : undefined
              }
            >
              {selecting ? (
                <View style={themed.checkbox} pointerEvents="none">
                  <Ionicons
                    name={selected ? 'checkbox' : 'square-outline'}
                    size={24}
                    color={selected ? colors.accent : colors.textMuted}
                  />
                </View>
              ) : null}
              <Pressable
                style={themed.thumb}
                onPress={selecting ? undefined : () => void playFile(item)}
                onLongPress={() => enterSelectMode(item.contentId)}
                delayLongPress={400}
                pointerEvents={selecting ? 'none' : 'auto'}
                accessibilityRole="button"
                accessibilityLabel={`Play ${displayTitle}`}
              >
                <Ionicons name="play-circle" size={36} color={colors.accent} />
              </Pressable>
              <View style={styles.cardBody}>
                <Text style={themed.cardTitle} numberOfLines={2}>
                  {displayTitle}
                </Text>
                <Text style={[Typography.meta, { color: colors.textMuted }]}>
                  {item.bytes ? formatBytes(item.bytes) : 'Saved locally'}
                  {savedOn ? ` · ${savedOn}` : ''}
                  {item.subjectName ? ` · ${item.subjectName}` : ''}
                  {item.classNumber ? ` · Class ${item.classNumber}` : ''}
                </Text>
                {!selecting ? (
                  <View style={styles.cardActions}>
                    <Pressable
                      style={themed.playBtn}
                      onPress={() => void playFile(item)}
                      onLongPress={() => enterSelectMode(item.contentId)}
                      delayLongPress={400}
                    >
                      <Ionicons name="play" size={16} color={colors.accentOnAccent} />
                      <Text style={themed.playBtnText}>Play</Text>
                    </Pressable>
                    <Pressable
                      style={themed.deleteBtn}
                      onPress={() => deleteFile(item)}
                      onLongPress={() => enterSelectMode(item.contentId)}
                      delayLongPress={400}
                      accessibilityLabel={`Delete ${displayTitle}`}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />

      <OttPlaybackModal visible={!!playing} onClose={closePlayback}>
        {playing ? (
          <OttOfflineVideoPlayer
            file={playing}
            onClose={closePlayback}
            screenProtectionEnabled={screenProtectionOn}
            allowCasting={castingAllowed}
            audience={audience}
          />
        ) : null}
      </OttPlaybackModal>
    </View>
  );
}

const styles = StyleSheet.create({
  listContent: { flexGrow: 1 },
  columnWrap: { gap: 12 },
  header: { paddingBottom: 12, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleFlex: { flex: 1 },
  cardGrid: { flex: 1 },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 16,
    gap: 12,
  },
  cardBody: { flex: 1, minWidth: 0, gap: 6 },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
});
