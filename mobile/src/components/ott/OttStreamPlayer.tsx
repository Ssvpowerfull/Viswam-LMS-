import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getToken } from '@/src/lib/api';

type Props = {
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
};

function isIframeEmbed(url: string): boolean {
  return url.includes('iframe.mediadelivery.net');
}

function isNativePlayableUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false;
  if (isIframeEmbed(lower)) return false;
  return (
    lower.includes('.m3u8') ||
    lower.includes('.mp4') ||
    lower.includes('/content-download') ||
    lower.includes('.b-cdn.net') ||
    lower.includes('cdn.viswam.com')
  );
}

function pickNativeStreamUri(
  hlsUrl?: string | null,
  nativePlaybackUrl?: string | null,
  playbackUrl?: string,
): string | null {
  for (const url of [hlsUrl, nativePlaybackUrl, playbackUrl]) {
    if (url && isNativePlayableUrl(url)) return url;
  }
  return null;
}

/** Online OTT stream — native HLS/MP4 on Android (WebView iframe crashes many devices). */
export function OttStreamPlayer({
  title,
  playbackUrl,
  hlsUrl,
  nativePlaybackUrl,
  onClose,
  onPlaybackStarted,
}: Props) {
  const startedRef = useRef(false);
  const videoRef = useRef<Video>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [videoHeaders, setVideoHeaders] = useState<Record<string, string> | undefined>();
  const [loading, setLoading] = useState(true);

  const nativeUri = pickNativeStreamUri(hlsUrl, nativePlaybackUrl, playbackUrl);
  const useNative = Platform.OS !== 'web' && Boolean(nativeUri);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!nativeUri || nativeUri.includes('token=')) {
        if (!cancelled) setVideoHeaders(undefined);
        return;
      }
      const token = await getToken();
      if (!cancelled) {
        setVideoHeaders(token ? { Authorization: `Bearer ${token}` } : undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [nativeUri]);

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const onPlaybackStatusUpdate = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      if (status.isPlaying) {
        setLoading(false);
        notifyStart();
      }
    },
    [notifyStart],
  );

  const startPlayback = useCallback(async () => {
    const ref = videoRef.current;
    if (!ref) return;
    try {
      await ref.playAsync();
    } catch {
      /* native controls remain available */
    }
  }, []);

  if (useNative && nativeUri) {
    return (
      <SafeAreaView style={styles.root} edges={[]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={styles.nativeStage}>
          <Video
            ref={videoRef}
            source={{ uri: nativeUri, headers: videoHeaders }}
            style={styles.video}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay
            onLoad={() => {
              setLoading(false);
              void startPlayback();
              notifyStart();
            }}
            onPlaybackStatusUpdate={onPlaybackStatusUpdate}
            onError={() =>
              setLoadError('Could not play stream. Try Download on Wi‑Fi or contact your school admin.')
            }
          />
          {loading && !loadError ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#34d399" />
              <Text style={styles.loadingText}>Starting playback…</Text>
            </View>
          ) : null}
          {loadError ? (
            <View style={styles.errorOverlay}>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable onPress={() => void startPlayback()} style={styles.errorBtn}>
                <Text style={styles.errorBtnText}>Try again</Text>
              </Pressable>
              <Pressable onPress={onClose} style={styles.errorBtnSecondary}>
                <Text style={styles.errorBtnSecondaryText}>Close</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  if (isIframeEmbed(playbackUrl)) {
    return (
      <SafeAreaView style={styles.root} edges={[]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12} style={styles.backBtn}>
            <Ionicons name="chevron-back" size={24} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={styles.errorOverlay}>
          <Text style={styles.errorText}>
            Live stream is not configured for this device. Use Download to watch offline, or ask your
            admin to update OTT streaming settings.
          </Text>
          <Pressable onPress={onClose} style={styles.errorBtn}>
            <Text style={styles.errorBtnText}>Close</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={[]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={24} color="#fff" />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <WebView
        source={{ uri: playbackUrl }}
        style={styles.web}
        allowsFullscreenVideo={Platform.OS === 'ios'}
        mediaPlaybackRequiresUserAction={false}
        onLoadEnd={notifyStart}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1, color: '#fff', fontWeight: '600', fontSize: 16 },
  web: { flex: 1, backgroundColor: '#000' },
  nativeStage: { flex: 1, backgroundColor: '#000' },
  video: { flex: 1, width: '100%' },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: 12,
  },
  loadingText: { color: '#fff', fontSize: 14 },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  errorText: { color: '#fff', textAlign: 'center', fontSize: 15, lineHeight: 22 },
  errorBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  errorBtnText: { color: '#0B1F3A', fontWeight: '600' },
  errorBtnSecondary: { paddingVertical: 8, paddingHorizontal: 16 },
  errorBtnSecondaryText: { color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
});
