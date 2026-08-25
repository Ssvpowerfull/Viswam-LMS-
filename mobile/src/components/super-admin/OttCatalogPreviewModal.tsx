import { useEffect, useMemo } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import { ViswamWebVideo } from '@/src/components/ViswamWebVideo';
import { YouTubeEmbedWebView } from '@/src/components/YouTubeEmbedWebView';
import { beginLandscapePlayback, restorePortraitAfterPlayback } from '@/src/lib/app-orientation';
import { isBunnyStreamEmbedUrl } from '@/src/lib/media-url';
import {
  buildBunnyEmbedHtml,
  dedupePlaybackUris,
  isNativePlayableStreamUrl,
  pickOttCatalogStreamPlaybackUrl,
  prioritizePlaybackUris,
} from '@/src/lib/ott-stream-playback';
import type { OttCatalogPreviewPayload } from '@/src/lib/super-admin/content';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';
import { colors, spacing } from '@/src/theme';

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  mediaLayer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  media: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000',
  },
  stateLayer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.surface,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: '#000',
  },
  loadingText: {
    fontSize: 14,
    color: colors.textMuted,
    marginTop: 4,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
});

type Props = {
  visible: boolean;
  title: string;
  loading: boolean;
  error: string | null;
  mode: 'video' | 'youtube' | null;
  url: string | null;
  stream: OttCatalogPreviewPayload | null;
  onClose: () => void;
};

function isLocalPlaybackUri(url: string): boolean {
  return /^(file|content|ph|assets-library):/i.test(url.trim());
}

/** HTML5 video in WebView - reliable for JWT proxy URLs and Android catalog preview. */
function shouldUseHtml5VideoPlayback(url: string): boolean {
  if (!url || isLocalPlaybackUri(url)) return false;
  if (shouldUseWebVideoFallback()) return true;
  if (Platform.OS === 'android') return true;
  const lower = url.toLowerCase();
  if (lower.includes('/content-download') || lower.includes('token=')) return true;
  return false;
}

const webViewMediaProps = {
  style: styles.media,
  allowsFullscreenVideo: true,
  allowsInlineMediaPlayback: true,
  mediaPlaybackRequiresUserAction: false,
  javaScriptEnabled: true,
  domStorageEnabled: true,
  scrollEnabled: false,
  bounces: false,
} as const;

function CatalogVideoPlayer({ uri, title }: { uri: string; title: string }) {
  if (shouldUseHtml5VideoPlayback(uri)) {
    return <ViswamWebVideo uri={uri} title={title} style={styles.media} />;
  }
  return (
    <ViswamVideoPlayer
      uri={uri}
      title={title}
      style={styles.media}
      contentFit="contain"
      nativeControls
    />
  );
}

function StreamPreviewBody({
  stream,
  title,
}: {
  stream: Extract<OttCatalogPreviewPayload, { mode: 'stream' }>;
  title: string;
}) {
  const embedUrl = stream.playbackUrl.includes('iframe.mediadelivery.net')
    ? stream.playbackUrl
    : null;

  const playbackUris = useMemo(
    () =>
      prioritizePlaybackUris(
        dedupePlaybackUris([
          pickOttCatalogStreamPlaybackUrl(stream),
          ...(stream.playbackUris || []),
          stream.nativePlaybackUrl,
          stream.mp4Url,
          ...(stream.mp4Urls || []),
          stream.hlsUrl,
          stream.playbackUrl,
        ]),
      ),
    [stream],
  );

  if (embedUrl) {
    return <WebView source={{ html: buildBunnyEmbedHtml(embedUrl) }} {...webViewMediaProps} />;
  }

  const activeUri = playbackUris[0] || null;
  if (activeUri) {
    return (
      <CatalogVideoPlayer
        key={activeUri}
        uri={activeUri}
        title={title}
      />
    );
  }

  if (isNativePlayableStreamUrl(stream.playbackUrl)) {
    return <CatalogVideoPlayer uri={stream.playbackUrl} title={title} />;
  }

  return (
    <View style={styles.centered}>
      <Text style={styles.errorText}>Stream player could not start for this device.</Text>
    </View>
  );
}

function FilePreviewBody({
  mode,
  url,
  title,
}: {
  mode: 'video' | 'youtube';
  url: string;
  title: string;
}) {
  if (mode === 'youtube') {
    if (isBunnyStreamEmbedUrl(url)) {
      return (
        <WebView
          source={{ html: buildBunnyEmbedHtml(url) }}
          {...webViewMediaProps}
        />
      );
    }
    return <YouTubeEmbedWebView url={url} style={styles.media} />;
  }

  return <CatalogVideoPlayer uri={url} title={title} />;
}

export function OttCatalogPreviewModal({
  visible,
  title,
  loading,
  error,
  mode,
  url,
  stream,
  onClose,
}: Props) {
  const insets = useSafeAreaInsets();
  const streamPayload = stream?.mode === 'stream' ? stream : null;
  const showMedia = !loading && !error && (streamPayload || (mode && url));

  useEffect(() => {
    if (!visible) return;
    void beginLandscapePlayback();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => {
      sub.remove();
      void restorePortraitAfterPlayback();
    };
  }, [visible, onClose]);

  const handleClose = () => {
    void restorePortraitAfterPlayback();
    onClose();
  };

  return (
    <OttPlaybackModal visible={visible} onClose={handleClose}>
      <View style={styles.root}>
        {showMedia ? (
          <View style={styles.mediaLayer}>
            {streamPayload ? (
              <StreamPreviewBody stream={streamPayload} title={title} />
            ) : mode && url ? (
              <FilePreviewBody mode={mode} url={url} title={title} />
            ) : null}
          </View>
        ) : (
          <View style={[styles.stateLayer, { paddingTop: Math.max(insets.top, 12) + 56 }]}>
            {loading ? (
              <>
                <ActivityIndicator size="large" color={colors.emerald} />
                <Text style={styles.loadingText}>Preparing preview…</Text>
              </>
            ) : (
              <>
                <Ionicons name="alert-circle-outline" size={40} color={colors.textMuted} />
                <Text style={styles.errorTitle}>Could not open video</Text>
                <Text style={styles.errorText}>
                  {error || 'No preview available for this video.'}
                </Text>
              </>
            )}
          </View>
        )}

        <VideoPlayerTopChrome
          title={title}
          onClose={handleClose}
          variant={showMedia ? 'dark' : 'light'}
        />
      </View>
    </OttPlaybackModal>
  );
}
