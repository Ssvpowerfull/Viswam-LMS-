import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { OttOfflineVideoPlayer } from '@/src/components/ott/OttOfflineVideoPlayer';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { OttStreamPlayer } from '@/src/components/ott/OttStreamPlayer';
import { useAuth } from '@/src/lib/auth';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { getOttContentDownloadProxyUrl } from '@/src/lib/media-url';
import {
  confirmAdminOttDownload,
  confirmTeacherOttDownload,
  confirmOttDownload,
  confirmOttStreamStart,
  fetchOttQuota,
  requestAdminOttDownload,
  requestTeacherOttDownload,
  requestOttDownload,
  resolveOttMode,
  startOttStreamSession,
  type OttAudience,
  type OttQuotaStatus,
  type OttStreamPayload,
} from '@/src/lib/ott-api';
import {
  downloadOttToDevice,
  formatBytes,
  getOfflineFile,
  removeOfflineOtt,
  toPlaybackUri,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import { normalizeOttAccountId, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import {
  STREAMING_BG,
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  row: AdminLearningPathRow;
  audience: OttAudience;
  topicLabel?: string;
  productLabel?: string;
  onBack: () => void;
};

export function PathsOttVideoDetail({
  row,
  audience,
  topicLabel,
  productLabel,
  onBack,
}: Props) {
  const { user } = useAuth();
  const accountId = useMemo(() => normalizeOttAccountId(user), [user]);
  const offlineScope = useMemo<OttOfflineStorageScope>(
    () => resolveOttOfflineScope(audience, accountId),
    [audience, accountId],
  );

  const contentId = String(row._id);
  const [quota, setQuota] = useState<OttQuotaStatus | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [offlineFile, setOfflineFile] = useState<OfflineOttFile | null>(null);
  const [checkingOffline, setCheckingOffline] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState(0);
  const [playing, setPlaying] = useState<OfflineOttFile | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [streamingLoading, setStreamingLoading] = useState(false);
  const [prefetchedStream, setPrefetchedStream] = useState<OttStreamPayload | null>(null);
  const streamPrefetchRef = useRef<ReturnType<typeof startOttStreamSession> | null>(null);

  const streamSource = useMemo(
    () => ({
      title: row.title,
      fileUrl: row.fileUrl,
      downloadUrl: (row as { downloadUrl?: string }).downloadUrl,
    }),
    [row],
  );

  useEffect(() => {
    let cancelled = false;
    const task = startOttStreamSession(contentId, audience, streamSource);
    streamPrefetchRef.current = task;
    void task.then((result) => {
      if (!cancelled && result.ok) setPrefetchedStream(result.session);
    });
    return () => {
      cancelled = true;
    };
  }, [audience, contentId, streamSource]);

  const refreshOffline = useCallback(async () => {
    setCheckingOffline(true);
    const local = await getOfflineFile(contentId, offlineScope);
    setOfflineFile(local);
    setCheckingOffline(false);
  }, [contentId, offlineScope]);

  useEffect(() => {
    void (async () => {
      setQuotaLoading(true);
      const q = await fetchOttQuota(audience);
      setQuota(q);
      setQuotaLoading(false);
    })();
    void refreshOffline();
  }, [audience, refreshOffline]);

  const startDownload = async () => {
    if (downloading) return;

    if (!showDownload) {
      Alert.alert('Downloads disabled', 'Streaming-only mode — watch online instead.');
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

    setDownloading(true);
    setDownloadPercent(0);
    try {
      const res =
        audience === 'admin'
          ? await requestAdminOttDownload(contentId)
          : audience === 'teacher'
            ? await requestTeacherOttDownload(contentId)
            : await requestOttDownload(contentId);

      const body = res.data as {
        success?: boolean;
        data?: {
          alreadyDownloaded?: boolean;
          downloadUrl?: string;
          bytes?: number;
          title?: string;
        };
        message?: string;
      };
      const payload = body?.data ?? {};
      const downloadUrl = payload.downloadUrl;
      if (!res.ok || !downloadUrl) {
        Alert.alert(
          'Download blocked',
          res.message || body?.message || 'Video file unavailable — contact your administrator.',
        );
        return;
      }

      const title = payload.title || row.title || 'Video';
      const proxyUrl = await getOttContentDownloadProxyUrl(downloadUrl, title);
      await downloadOttToDevice(
        contentId,
        proxyUrl,
        title,
        offlineScope,
        (p) => setDownloadPercent(p.percent),
        {
          classNumber: row.classNumber,
          productCode: row.productCode,
        },
      );

      const saved = await getOfflineFile(contentId, offlineScope);
      const info = saved ? await FileSystem.getInfoAsync(saved.localUri) : null;
      const bytes =
        info && info.exists && 'size' in info && typeof info.size === 'number'
          ? info.size
          : payload.bytes || 0;

      if (!payload.alreadyDownloaded) {
        if (audience === 'admin') {
          const confirm = await confirmAdminOttDownload(contentId, bytes);
          const q = (confirm.data as { data?: { quota?: OttQuotaStatus } })?.data?.quota;
          if (q) setQuota(q);
        } else if (audience === 'teacher') {
          const confirm = await confirmTeacherOttDownload(contentId, bytes);
          const q = (confirm.data as { data?: { quota?: OttQuotaStatus } })?.data?.quota;
          if (q) setQuota(q);
        } else {
          await confirmOttDownload(contentId, bytes);
          const q = await fetchOttQuota(audience);
          if (q) setQuota(q);
        }
      }

      await refreshOffline();
      Alert.alert(
        'Downloaded',
        saved
          ? 'Saved on this device. Tap Play offline to watch.'
          : 'Download finished. Open the Downloads tab to play offline.',
      );
    } catch (e: unknown) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setDownloading(false);
      setDownloadPercent(0);
    }
  };

  const playOffline = async () => {
    const verified = await getOfflineFile(contentId, offlineScope);
    if (!verified?.localUri) {
      Alert.alert(
        'File not found',
        'This download is missing on the device. Download again when you are online.',
      );
      await refreshOffline();
      return;
    }
    setOfflineFile(verified);
    const playbackUri = toPlaybackUri(verified.localUri);
    if (!playbackUri) {
      Alert.alert('Cannot play', 'The offline file path is invalid. Download again when online.');
      return;
    }
    setPlaying({
      ...verified,
      localUri: playbackUri,
    });
  };

  const removeOfflineDownload = () => {
    const title = row.title || 'this video';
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
                await removeOfflineOtt(contentId, offlineScope);
                if (playing?.contentId === contentId) setPlaying(null);
                await refreshOffline();
              } catch (e: unknown) {
                Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again.');
              }
            })();
          },
        },
      ],
    );
  };

  const quotaLine = quota
    ? `${formatBytes(quota.schoolBytesUsed)} / ${quota.schoolMonthlyDownloadGB} GB used this month`
    : '';

  const ottMode = resolveOttMode(quota);
  const showStream =
    quota == null
      ? true
      : (ottMode === 'stream' || ottMode === 'hybrid') && quota.streamingEnabled !== false;
  const showDownload =
    quota == null ? true : ottMode === 'download' || ottMode === 'hybrid';
  const hybridMode = ottMode === 'hybrid' || (showStream && showDownload);

  const watchOnline = async () => {
    if (streamingLoading) return;
    if (prefetchedStream) {
      setStreaming(prefetchedStream);
      return;
    }
    setStreamingLoading(true);
    try {
      const result = await (streamPrefetchRef.current ??
        startOttStreamSession(contentId, audience, streamSource));
      if (!result.ok) {
        Alert.alert('Cannot play online', result.message);
        return;
      }
      setPrefetchedStream(result.session);
      setStreaming(result.session);
    } catch (e: unknown) {
      Alert.alert('Stream failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setStreamingLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Pressable style={styles.backRow} onPress={onBack} accessibilityRole="button">
        <Ionicons name="chevron-back" size={22} color={STREAMING_GOLD} />
        <Text style={styles.backText}>{topicLabel || 'Content'}</Text>
      </Pressable>

      <View style={styles.body}>
        <LinearGradient colors={['#1A3557', '#254A73']} style={styles.hero}>
          <Ionicons name="download-outline" size={42} color="#fff" />
        </LinearGradient>

        <Text style={styles.title}>{row.title || 'Untitled video'}</Text>
        <Text style={styles.subtitle}>
          {[productLabel, topicLabel, row.classNumber ? `Class ${row.classNumber}` : '']
            .filter(Boolean)
            .join(' · ')}
        </Text>

        <View style={styles.infoCard}>
          <Ionicons name="information-circle-outline" size={18} color={STREAMING_GOLD} />
          <Text style={styles.infoText}>
            {hybridMode
              ? 'Hybrid mode: watch online now or download for offline viewing later.'
              : showStream
                ? 'Watch online while connected on this device.'
                : 'Download this lesson for offline viewing. Manage saved videos in the Downloads tab.'}
          </Text>
        </View>

        {quotaLoading || checkingOffline ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator color={STREAMING_GOLD} size="large" />
            <Text style={styles.loadingLabel}>Loading video options…</Text>
          </View>
        ) : (
          <>
            {showStream ? (
              <Pressable
                style={[styles.streamBtn, streamingLoading && styles.btnDisabled]}
                onPress={() => void watchOnline()}
                disabled={streamingLoading}
              >
                {streamingLoading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Ionicons name="play-circle-outline" size={22} color="#fff" />
                )}
                <Text style={styles.streamBtnText}>
                  {streamingLoading ? 'Starting stream…' : 'Watch online'}
                </Text>
              </Pressable>
            ) : null}

            {offlineFile ? (
              <>
                <Pressable style={styles.primaryBtn} onPress={() => void playOffline()}>
                  <Ionicons name="play-circle" size={22} color="#0B1F3A" />
                  <Text style={styles.primaryBtnText}>Play offline</Text>
                </Pressable>
                <Pressable style={styles.deleteBtn} onPress={removeOfflineDownload}>
                  <Ionicons name="trash-outline" size={20} color="#fff" />
                  <Text style={styles.deleteBtnText}>Delete from device</Text>
                </Pressable>
              </>
            ) : showDownload ? (
              <Pressable
                style={[styles.secondaryBtn, downloading && styles.btnDisabled]}
                onPress={() => void startDownload()}
                disabled={downloading}
              >
                {downloading ? (
                  <>
                    <ActivityIndicator color="#fff" />
                    <Text style={styles.secondaryBtnText}>
                      Downloading{downloadPercent > 0 ? ` · ${Math.round(downloadPercent)}%` : '…'}
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="download-outline" size={22} color="#fff" />
                    <Text style={styles.secondaryBtnText}>Download for offline</Text>
                  </>
                )}
              </Pressable>
            ) : null}

            {quotaLine ? <Text style={styles.quotaLine}>{quotaLine}</Text> : null}
          </>
        )}
      </View>

      <OttPlaybackModal visible={!!streaming} onClose={() => setStreaming(null)}>
        {streaming ? (
          <OttStreamPlayer
            title={streaming.title}
            playbackUrl={streaming.playbackUrl}
            hlsUrl={streaming.hlsUrl}
            nativePlaybackUrl={streaming.nativePlaybackUrl}
            playbackUris={streaming.playbackUris}
            screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
            allowCasting
            onClose={() => setStreaming(null)}
            onPlaybackStarted={() => {
              void confirmOttStreamStart(contentId, audience);
            }}
          />
        ) : null}
      </OttPlaybackModal>

      <OttPlaybackModal visible={!!playing} onClose={() => setPlaying(null)}>
        {playing ? (
          <OttOfflineVideoPlayer
            file={playing}
            onClose={() => setPlaying(null)}
            screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
            allowCasting
          />
        ) : null}
      </OttPlaybackModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['2'],
    paddingBottom: spacing['1'],
  },
  backText: { color: STREAMING_GOLD, fontSize: 15, fontWeight: '700' },
  body: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['3'],
  },
  hero: {
    width: 88,
    height: 88,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing['4'],
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 28,
  },
  subtitle: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 13,
    marginTop: 6,
    lineHeight: 18,
  },
  infoCard: {
    flexDirection: 'row',
    gap: 10,
    marginTop: spacing['5'],
    padding: 14,
    borderRadius: 14,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  infoText: {
    flex: 1,
    color: STREAMING_TEXT_MUTED,
    fontSize: 13,
    lineHeight: 19,
  },
  loadingBlock: {
    marginTop: spacing['6'],
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  loadingLabel: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 14,
  },
  primaryBtn: {
    marginTop: spacing['6'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: STREAMING_GOLD,
    borderRadius: 14,
    paddingVertical: 14,
  },
  primaryBtnText: {
    color: '#0B1F3A',
    fontSize: 16,
    fontWeight: '800',
  },
  streamBtn: {
    marginTop: spacing['6'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1A3557',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: STREAMING_GOLD,
    paddingVertical: 14,
  },
  streamBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1A3557',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
    paddingVertical: 14,
  },
  secondaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  btnDisabled: { opacity: 0.75 },
  deleteBtn: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#7A1F1F',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 14,
  },
  deleteBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  quotaLine: {
    marginTop: 14,
    textAlign: 'center',
    color: STREAMING_TEXT_MUTED,
    fontSize: 12,
  },
});
