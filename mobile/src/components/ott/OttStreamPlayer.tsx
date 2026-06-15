import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import { getToken } from '@/src/lib/api';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';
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

/** Online OTT stream — native MP4/HLS first, Bunny embed WebView fallback on iOS. */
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
    const preferEmbed = shouldUseWebVideoFallback() && Boolean(embedUrl);
    setPlayerMode(
      preferEmbed ? 'embed' : nativeUris.length > 0 ? 'native' : embedUrl ? 'embed' : 'native',
    );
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

  let media: ReactNode = null;

  if (playerMode === 'embed' && embedHtml) {
    media = (
      <WebView
        source={{ html: embedHtml }}
        style={styles.media}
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
    );
  } else if (useNative && nativeUri) {
    media = (
      <ViswamVideoPlayer
        key={nativeUri}
        uri={nativeUri}
        title={title}
        headers={videoHeaders}
        style={styles.media}
        contentFit="contain"
        nativeControls
        shouldPlay={shouldPlay}
        onReady={() => {
          setLoading(false);
          notifyStart();
        }}
        onPlayingChange={(playing) => {
          if (playing) {
            setLoading(false);
            notifyStart();
          }
        }}
        onError={handlePlaybackError}
      />
    );
  } else if (playbackUrl && isNativePlayableStreamUrl(playbackUrl)) {
    media = (
      <WebView
        source={{ uri: playbackUrl }}
        style={styles.media}
        allowsFullscreenVideo
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        onLoadEnd={notifyStart}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
      />
    );
  } else {
    media = (
      <View style={styles.unavailable}>
        <Text style={styles.errorText}>Stream unavailable for this device.</Text>
        <Pressable onPress={onClose} style={styles.errorBtn}>
          <Text style={styles.errorBtnText}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.stage}>{media}</View>

      <VideoPlayerTopChrome title={title} onClose={onClose} closeLabel="Back" />

      {loading && !loadError ? (
        <View style={styles.loadingOverlay} pointerEvents="none">
          <ActivityIndicator size="large" color="#34d399" />
          <Text style={styles.loadingText}>
            {playerMode === 'embed' ? 'Loading player…' : 'Starting playback…'}
          </Text>
        </View>
      ) : null}

      {loadError ? (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            onPress={() => {
              if (switchToEmbed()) return;
              setShouldPlay(true);
              setLoadError(null);
              setLoading(true);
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
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  stage: { flex: 1, minHeight: 0, backgroundColor: '#000' },
  media: { flex: 1, width: '100%', height: '100%', backgroundColor: '#000' },
  unavailable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    gap: 12,
    zIndex: 50,
  },
  loadingText: { color: '#fff', fontSize: 14 },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    zIndex: 150,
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
