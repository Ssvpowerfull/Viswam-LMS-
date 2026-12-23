import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { OttOfflineVideoPlayer } from '@/src/components/ott/OttOfflineVideoPlayer';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { OttStreamPlayer } from '@/src/components/ott/OttStreamPlayer';
import { beginLandscapePlayback } from '@/src/lib/app-orientation';
import { useAuth } from '@/src/lib/auth';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { getOttContentDownloadProxyUrl } from '@/src/lib/media-url';
import {
  confirmOttStreamStart,
  fetchOttQuota,
  requestAdminOttDownload,
  requestTeacherOttDownload,
  requestOttDownload,
  resolveOttDownloadTitle,
  resolveOttMode,
  startOttStreamSession,
  type OttAudience,
  type OttQuotaStatus,
  type OttStreamPayload,
} from '@/src/lib/ott-api';
import { resolveAllowCasting } from '@/src/lib/ott-cast-policy';
import { confirmOttDownloadForQuota } from '@/src/lib/ott-quota-sync';
import {
  downloadOttToDevice,
  formatBytes,
  getOfflineFile,
  isOttDownloadCancelledError,
  listActiveOttDownloads,
  listPendingOttDownloads,
  OTT_OFFLINE_UNINSTALL_WARNING_SHORT,
  removeOfflineOtt,
  resumeParkedOttDownloads,
  subscribeOttDownloadProgress,
  toPlaybackUri,
  type OfflineOttFile,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';
import { normalizeOttAccountId, resolveOttAccountIdAsync, resolveOttOfflineScope } from '@/src/lib/ott-offline-scope';
import { matchPlatformProduct } from '@/src/lib/product-catalog';
import { getProductPoster } from '@/src/lib/product-posters';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { layout } from '@/src/design-system/tokens/spacing';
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
  const tabBarInset = useTabBarBottomInset();
  const [offlineScope, setOfflineScope] = useState<OttOfflineStorageScope>(() =>
    resolveOttOfflineScope(audience, normalizeOttAccountId(user)),
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const accountId = await resolveOttAccountIdAsync(user);
      if (cancelled) return;
      setOfflineScope(resolveOttOfflineScope(audience, accountId));
    })();
    return () => {
      cancelled = true;
    };
  }, [audience, user]);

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
      fileUrl:
        row.fileUrl ||
        (Array.isArray(row.fileUrls) ? row.fileUrls.find((u) => String(u || '').trim()) : undefined),
      downloadUrl: row.downloadUrl,
      subtitleUrl: row.subtitleUrl || null,
      subtitleLanguage: row.subtitleLanguage || null,
    }),
    [row],
  );
  const productCatalog = useMemo(
    () => matchPlatformProduct(row.productCode, productLabel),
    [productLabel, row.productCode],
  );
  const heroPoster = useMemo(
    () => getProductPoster(productCatalog?.key || row.productCode),
    [productCatalog?.key, row.productCode],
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

  // Restore live % when opening a folder video that is already downloading.
  useEffect(() => {
    if (!String(offlineScope).includes(':')) return;

    void resumeParkedOttDownloads(offlineScope);
    void listPendingOttDownloads(offlineScope).then((pending) => {
      const match = pending.find((p) => p.contentId === contentId);
      if (!match) return;
      setDownloading(true);
      setDownloadPercent(match.percent || 0);
    });
    const active = listActiveOttDownloads(offlineScope).find((p) => p.contentId === contentId);
    if (active) {
      setDownloading(true);
      setDownloadPercent(active.percent || 0);
    }

    return subscribeOttDownloadProgress((event) => {
      if (String(event.scope) !== String(offlineScope)) return;
      if (event.contentId !== contentId) return;
      if (event.status === 'progress') {
        setDownloading(true);
        setDownloadPercent((prev) => Math.max(prev, event.percent || 0));
        return;
      }
      setDownloading(false);
      if (event.status === 'done') {
        setDownloadPercent(100);
        void refreshOffline();
      }
    });
  }, [offlineScope, contentId, refreshOffline]);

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
      Alert.alert('Downloads disabled', 'Streaming-only mode - watch online instead.');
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
          subtitleUrl?: string | null;
          subtitleLanguage?: string | null;
          bytes?: number;
          title?: string;
          content?: { title?: string };
          download?: { title?: string };
        };
        message?: string;
      };
      const payload = body?.data ?? {};
      const downloadUrl = payload.downloadUrl;
      if (!res.ok || !downloadUrl) {
        Alert.alert(
          'Download blocked',
          res.message || body?.message || 'Video file unavailable - contact your administrator.',
        );
        return;
      }

      const title = resolveOttDownloadTitle(payload, row.title);
      const proxyUrl = await getOttContentDownloadProxyUrl(downloadUrl, title);
      await downloadOttToDevice(
        contentId,
        proxyUrl,
        title,
        offlineScope,
        (p) =>
          setDownloadPercent((prev) =>
            Math.max(prev, p.percent || 0),
          ),
        {
          classNumber: row.classNumber,
          productCode: row.productCode,
          subtitleUrl: payload?.subtitleUrl || row.subtitleUrl || null,
          subtitleLanguage: payload?.subtitleLanguage || row.subtitleLanguage || null,
        },
      );

      const saved = await getOfflineFile(contentId, offlineScope);
      const info = saved ? await FileSystem.getInfoAsync(saved.localUri) : null;
      const bytes =
        info && info.exists && 'size' in info && typeof info.size === 'number'
          ? info.size
          : payload.bytes || 0;

      if (!payload.alreadyDownloaded) {
        const confirm = await confirmOttDownloadForQuota(audience, contentId, bytes);
        if (confirm.quota) setQuota(confirm.quota);
        else {
          const q = await fetchOttQuota(audience);
          if (q) setQuota(q);
        }
      }

      await refreshOffline();
      Alert.alert(
        'Downloaded',
        `${
          saved
            ? audience === 'student'
              ? 'Saved on this device. Tap Play offline to watch.'
              : 'Saved on this device. Open the Downloads tab anytime to play offline.'
            : 'Download finished. Open the Downloads tab to play offline.'
        }\n\n${OTT_OFFLINE_UNINSTALL_WARNING_SHORT}`,
      );
    } catch (e: unknown) {
      if (isOttDownloadCancelledError(e)) return;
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
    void beginLandscapePlayback();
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
    if (offlineFile) {
      Alert.alert(
        'Already downloaded',
        'This video is saved on this device. Use Play offline to watch without using data.',
        [
          { text: 'OK', style: 'cancel' },
          { text: 'Play offline', onPress: () => void playOffline() },
        ],
      );
      return;
    }
    if (prefetchedStream) {
      void beginLandscapePlayback();
      setStreaming(prefetchedStream);
      setPrefetchedStream(null);
      streamPrefetchRef.current = null;
      return;
    }
    setStreamingLoading(true);
    try {
      const result = await (streamPrefetchRef.current ??
        startOttStreamSession(contentId, audience, streamSource));
      if (!result.ok) {
        Alert.alert(
          result.code === 'VIEW_LIMIT_REACHED' || /view limit reached/i.test(result.message || '')
            ? 'View limit reached'
            : 'Cannot play online',
          result.message,
        );
        return;
      }
      setPrefetchedStream(result.session);
      void beginLandscapePlayback();
      setStreaming(result.session);
    } catch (e: unknown) {
      Alert.alert('Stream failed', e instanceof Error ? e.message : 'Try again on Wi‑Fi');
    } finally {
      setStreamingLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.topBar}>
        <Pressable
          style={({ pressed }) => [styles.backPill, pressed && styles.pressed]}
          onPress={onBack}
          accessibilityRole="button"
        >
          <Ionicons name="chevron-back" size={19} color="#fff" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <View style={styles.lessonPill}>
          <View style={styles.lessonPillDot} />
          <Text style={styles.lessonPillText}>VIDEO LESSON</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.body, { paddingBottom: tabBarInset + 28 }]}
        showsVerticalScrollIndicator={false}
        bounces
      >
        <View style={styles.hero}>
          {heroPoster ? (
            <Image
              source={heroPoster}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          ) : (
            <LinearGradient
              colors={productCatalog?.gradient || ['#102743', '#1C4A76', '#0B1F3A']}
              style={StyleSheet.absoluteFill}
            />
          )}
          <LinearGradient
            colors={['rgba(3,9,18,0.08)', 'rgba(3,9,18,0.42)', 'rgba(3,9,18,0.96)']}
            locations={[0, 0.48, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.heroGlow} pointerEvents="none" />
          <View style={styles.heroPlay}>
            <Ionicons name="play" size={29} color="#132A45" />
          </View>
          <View style={styles.heroCopy}>
            <View style={styles.heroEyebrow}>
              <Ionicons name="sparkles" size={11} color="#F6D98D" />
              <Text style={styles.heroEyebrowText}>
                {(productLabel || 'SKILLHOUR').toUpperCase()}
              </Text>
            </View>
            <Text
              style={styles.title}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {row.title || 'Untitled video'}
            </Text>
            <Text style={styles.subtitle}>
              {[topicLabel, row.classNumber ? `Class ${row.classNumber}` : '']
                .filter(Boolean)
                .join('  ·  ')}
            </Text>
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <View>
            <Text style={styles.sectionKicker}>READY WHEN YOU ARE</Text>
            <Text style={styles.sectionTitle}>Start your lesson</Text>
          </View>
          <View style={styles.modeBadge}>
            <Ionicons
              name={hybridMode ? 'git-compare-outline' : showStream ? 'wifi-outline' : 'download-outline'}
              size={14}
              color={STREAMING_GOLD}
            />
            <Text style={styles.modeBadgeText}>
              {hybridMode ? 'ONLINE + OFFLINE' : showStream ? 'ONLINE' : 'OFFLINE'}
            </Text>
          </View>
        </View>

        {quotaLoading || checkingOffline ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator color={STREAMING_GOLD} size="large" />
            <Text style={styles.loadingLabel}>Preparing your lesson…</Text>
          </View>
        ) : (
          <View style={styles.actionsCard}>
            {showStream && !offlineFile ? (
              <Pressable
                style={({ pressed }) => [
                  styles.watchBtn,
                  (streamingLoading || pressed) && styles.btnPressed,
                ]}
                onPress={() => void watchOnline()}
                disabled={streamingLoading}
              >
                <View style={styles.watchBtnIcon}>
                  {streamingLoading ? (
                    <ActivityIndicator color="#132A45" size="small" />
                  ) : (
                    <Ionicons name="play" size={20} color="#132A45" />
                  )}
                </View>
                <View style={styles.actionText}>
                  <Text style={styles.watchBtnText}>
                    {streamingLoading ? 'Starting your lesson…' : 'Watch lesson'}
                  </Text>
                  <Text style={styles.watchBtnSub}>Play instantly on this device</Text>
                </View>
                <Ionicons name="arrow-forward" size={20} color="#132A45" />
              </Pressable>
            ) : null}

            {offlineFile ? (
              <View style={styles.offlinePanel}>
                <View style={styles.offlineHead}>
                  <View style={styles.offlineReadyIcon}>
                    <Ionicons name="checkmark" size={18} color="#fff" />
                  </View>
                  <View style={styles.actionText}>
                    <Text style={styles.offlineTitle}>Download video</Text>
                    <Text style={styles.offlineSub}>
                      Saved securely on this device · {OTT_OFFLINE_UNINSTALL_WARNING_SHORT}
                    </Text>
                  </View>
                </View>
                <View style={styles.offlineActions}>
                  <Pressable
                    style={({ pressed }) => [styles.offlinePlayBtn, pressed && styles.btnPressed]}
                    onPress={() => void playOffline()}
                  >
                    <Ionicons name="play" size={17} color="#fff" />
                    <Text style={styles.offlinePlayText}>Play offline</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.removeBtn, pressed && styles.btnPressed]}
                    onPress={removeOfflineDownload}
                    accessibilityLabel="Delete offline video"
                  >
                    <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
                  </Pressable>
                </View>
              </View>
            ) : showDownload ? (
              <Pressable
                style={({ pressed }) => [
                  styles.downloadBtn,
                  (downloading || pressed) && styles.btnPressed,
                ]}
                onPress={() => void startDownload()}
                disabled={downloading}
              >
                <View style={styles.downloadIcon}>
                  {downloading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Ionicons name="download-outline" size={20} color="#fff" />
                  )}
                </View>
                <View style={styles.actionText}>
                  <Text style={styles.downloadText}>
                    {downloading
                      ? `Downloading${downloadPercent > 0 ? ` · ${Math.round(downloadPercent)}%` : '…'}`
                      : 'Download for offline'}
                  </Text>
                  <Text style={styles.downloadSub}>
                    Watch later without internet · {OTT_OFFLINE_UNINSTALL_WARNING_SHORT}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={19} color="rgba(255,255,255,0.65)" />
              </Pressable>
            ) : null}
          </View>
        )}

        <View style={styles.infoCard}>
          <View style={styles.infoIcon}>
            <Ionicons name="shield-checkmark-outline" size={19} color={STREAMING_GOLD} />
          </View>
          <View style={styles.actionText}>
            <Text style={styles.infoTitle}>Your protected learning space</Text>
            <Text style={styles.infoText}>
              {hybridMode
                ? 'Watch online now or save this lesson securely for later. Uninstalling the app deletes offline downloads.'
                : showStream
                  ? 'This lesson is ready to stream while you are connected.'
                  : 'Save this lesson securely and watch it from Downloads. Uninstalling the app deletes offline downloads.'}
            </Text>
          </View>
        </View>

        {quotaLine ? <Text style={styles.quotaLine}>{quotaLine}</Text> : null}
      </ScrollView>

      <OttPlaybackModal visible={!!streaming} onClose={() => setStreaming(null)}>
        {streaming ? (
          <OttStreamPlayer
            title={streaming.title}
            playbackUrl={streaming.playbackUrl}
            hlsUrl={streaming.hlsUrl}
            nativePlaybackUrl={streaming.nativePlaybackUrl}
            playbackUris={streaming.playbackUris}
            castUrl={streaming.castUrl}
            subtitleUrl={streaming.subtitleUrl}
            screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
            allowCasting={resolveAllowCasting(
              quota?.allowCastingEnabled,
              quota?.screenProtectionEnabled !== false,
            )}
            audience={audience}
            contentId={contentId}
            subjectId={typeof row.subject === 'object' ? row.subject?._id : undefined}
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
            allowCasting={resolveAllowCasting(
              quota?.allowCastingEnabled,
              quota?.screenProtectionEnabled !== false,
            )}
            audience={audience}
            subjectId={typeof row.subject === 'object' ? row.subject?._id : undefined}
          />
        ) : null}
      </OttPlaybackModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  scrollView: { flex: 1 },
  pressed: { opacity: 0.72 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: 10,
  },
  backPill: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  backText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  lessonPill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(212,175,90,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,90,0.22)',
  },
  lessonPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: STREAMING_GOLD,
  },
  lessonPillText: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  body: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: 6,
    paddingBottom: 56,
  },
  hero: {
    minHeight: 360,
    borderRadius: 28,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#102743',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  heroGlow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -120,
    right: -80,
    backgroundColor: 'rgba(246,217,141,0.13)',
  },
  heroPlay: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
    backgroundColor: '#F6D98D',
    borderWidth: 6,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  heroCopy: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 22,
  },
  heroEyebrow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    marginBottom: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(5,12,23,0.48)',
    borderWidth: 1,
    borderColor: 'rgba(246,217,141,0.25)',
  },
  heroEyebrowText: {
    color: '#F6D98D',
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    marginTop: 7,
    lineHeight: 18,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 26,
    marginBottom: 14,
  },
  sectionKicker: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.25,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.35,
    marginTop: 3,
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(212,175,90,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(212,175,90,0.2)',
  },
  modeBadgeText: {
    color: STREAMING_GOLD,
    fontSize: 7.5,
    fontWeight: '900',
    letterSpacing: 0.75,
  },
  actionsCard: {
    gap: 12,
  },
  loadingBlock: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 28,
    borderRadius: 22,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  loadingLabel: {
    color: STREAMING_TEXT_MUTED,
    fontSize: 13,
  },
  watchBtn: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#F6D98D',
  },
  watchBtnIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 2,
    backgroundColor: 'rgba(19,42,69,0.12)',
  },
  actionText: { flex: 1 },
  watchBtnText: {
    color: '#132A45',
    fontSize: 16,
    fontWeight: '900',
  },
  watchBtnSub: {
    color: 'rgba(19,42,69,0.65)',
    fontSize: 10.5,
    marginTop: 3,
  },
  downloadBtn: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  downloadIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1A3557',
  },
  downloadText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  downloadSub: { color: STREAMING_TEXT_MUTED, fontSize: 10.5, marginTop: 3 },
  offlinePanel: {
    padding: 15,
    gap: 14,
    borderRadius: 20,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.22)',
  },
  offlineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  offlineReadyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#168A61',
  },
  offlineTitle: { color: '#fff', fontSize: 14, fontWeight: '800' },
  offlineSub: { color: STREAMING_TEXT_MUTED, fontSize: 10.5, marginTop: 3 },
  offlineActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  offlinePlayBtn: {
    minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 14,
    backgroundColor: '#168A61',
  },
  offlinePlayText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  removeBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(127,29,29,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.2)',
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    marginTop: 18,
    padding: 15,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(212,175,90,0.1)',
  },
  infoTitle: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '800',
    marginBottom: 4,
  },
  infoText: { color: STREAMING_TEXT_MUTED, fontSize: 11, lineHeight: 16 },
  btnPressed: { opacity: 0.68 },
  quotaLine: {
    marginTop: 16,
    textAlign: 'center',
    color: STREAMING_TEXT_MUTED,
    fontSize: 10.5,
  },
});
