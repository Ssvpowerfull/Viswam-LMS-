import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getToken } from '@/src/lib/api';
import {
  buildBunnyEmbedHtml,
  dedupePlaybackUris,
  isNativePlayableStreamUrl,
} from '@/src/lib/ott-stream-playback';

type Props = {
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  playbackUris?: string[];
  onClose: () => void;
  onPlaybackStarted?: () => void;
};

type PlayerMode = 'native' | 'embed';

function isIframeEmbed(url: string): boolean {
  return url.includes('iframe.mediadelivery.net');
}

/** Online OTT stream — native MP4/HLS first, Bunny embed WebView fallback on Android. */
export function OttStreamPlayer({
  title,
  playbackUrl,
  hlsUrl,
  nativePlaybackUrl,
  playbackUris,
  onClose,
  onPlaybackStarted,
}: Props) {
  const startedRef = useRef(false);
  const videoRef = useRef<Video>(null);
  const uriIndexRef = useRef(0);
  const [uriIndex, setUriIndex] = useState(0);
  const [playerMode, setPlayerMode] = useState<PlayerMode>('native');
  const [shouldPlay, setShouldPlay] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [videoHeaders, setVideoHeaders] = useState<Record<string, string> | undefined>();
  const [loading, setLoading] = useState(true);

  const embedUrl = isIframeEmbed(playbackUrl) ? playbackUrl : null;
  const embedHtml = useMemo(
    () => (embedUrl ? buildBunnyEmbedHtml(embedUrl) : null),
    [embedUrl],
  );

  const nativeUris = useMemo(
    () =>
      dedupePlaybackUris([
        ...(playbackUris || []),
        nativePlaybackUrl,
        ...(hlsUrl ? [hlsUrl] : []),
      ]),
    [playbackUris, nativePlaybackUrl, hlsUrl],
  );

  const nativeUri = playerMode === 'native' ? nativeUris[uriIndex] || null : null;
  const useNative = Platform.OS !== 'web' && playerMode === 'native' && Boolean(nativeUri);

  useEffect(() => {
    uriIndexRef.current = 0;
    setUriIndex(0);
    setPlayerMode(nativeUris.length > 0 ? 'native' : embedUrl ? 'embed' : 'native');
    setShouldPlay(true);
    setLoadError(null);
    setLoading(true);
    startedRef.current = false;
  }, [nativeUris.join('|'), embedUrl]);

  useEffect(() => {
    uriIndexRef.current = uriIndex;
  }, [uriIndex]);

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

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const onPlaybackStatusUpdate = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      setShouldPlay(status.isPlaying);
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
      setShouldPlay(true);
      await ref.playAsync();
    } catch {
      /* native controls remain available */
    }
  }, []);

  const switchToEmbed = useCallback(() => {
    if (!embedUrl) return false;
    setPlayerMode('embed');
    setLoadError(null);
    setLoading(true);
    return true;
  }, [embedUrl]);

  const tryNextUri = useCallback(() => {
    const next = uriIndexRef.current + 1;
    if (next < nativeUris.length) {
      uriIndexRef.current = next;
      setUriIndex(next);
      setLoadError(null);
      setLoading(true);
      setShouldPlay(true);
      return true;
    }
    return false;
  }, [nativeUris.length]);

  const handlePlaybackError = useCallback(() => {
    if (tryNextUri()) return;
    if (switchToEmbed()) return;
    setLoadError('Could not play stream. Check your connection or contact your school admin.');
    setLoading(false);
  }, [switchToEmbed, tryNextUri]);

  const handleEmbedLoad = useCallback(() => {
    setLoading(false);
    notifyStart();
  }, [notifyStart]);

  if (playerMode === 'embed' && embedHtml) {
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
          <WebView
            source={{ html: embedHtml }}
            style={styles.web}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            onLoadEnd={handleEmbedLoad}
            onError={() => {
              setLoadError('Could not load the online player. Check your connection and try again.');
              setLoading(false);
            }}
          />
          {loading && !loadError ? (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#34d399" />
              <Text style={styles.loadingText}>Loading player…</Text>
            </View>
          ) : null}
          {loadError ? (
            <View style={styles.errorOverlay}>
              <Text style={styles.errorText}>{loadError}</Text>
              <Pressable onPress={onClose} style={styles.errorBtn}>
                <Text style={styles.errorBtnText}>Close</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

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
            key={nativeUri}
            ref={videoRef}
            source={{ uri: nativeUri, headers: videoHeaders }}
            style={styles.video}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay={shouldPlay}
            onLoad={() => {
              setLoading(false);
              void startPlayback();
            }}
            onPlaybackStatusUpdate={onPlaybackStatusUpdate}
            onError={handlePlaybackError}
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
              <Pressable
                onPress={() => {
                  if (switchToEmbed()) return;
                  void startPlayback();
                }}
                style={styles.errorBtn}
              >
                <Text style={styles.errorBtnText}>{embedUrl ? 'Try online player' : 'Try again'}</Text>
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

  if (playbackUrl && isNativePlayableStreamUrl(playbackUrl)) {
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
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          onLoadEnd={notifyStart}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
        />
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
      <View style={styles.errorOverlay}>
        <Text style={styles.errorText}>Stream unavailable for this device.</Text>
        <Pressable onPress={onClose} style={styles.errorBtn}>
          <Text style={styles.errorBtnText}>Close</Text>
        </Pressable>
      </View>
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
