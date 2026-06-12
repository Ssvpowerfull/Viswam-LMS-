import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
};

function pickNativeStreamUri(hlsUrl?: string | null, nativePlaybackUrl?: string | null, playbackUrl?: string) {
  const candidates = [hlsUrl, nativePlaybackUrl, playbackUrl].filter(Boolean) as string[];
  for (const url of candidates) {
    if (!url.includes('iframe.mediadelivery.net')) return url;
  }
  return null;
}

/** Online OTT stream — native HLS on Android/TV (WebView iframe crashes many boxes). */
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

  const nativeUri = pickNativeStreamUri(hlsUrl, nativePlaybackUrl, playbackUrl);
  const useNative = Platform.OS !== 'web' && Boolean(nativeUri);

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

  const onPlaybackStatusUpdate = useCallback(
    (status: AVPlaybackStatus) => {
      if (!status.isLoaded) return;
      if (status.isPlaying) notifyStart();
    },
    [notifyStart],
  );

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
            source={{ uri: nativeUri }}
            style={styles.video}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay
            onLoad={notifyStart}
            onPlaybackStatusUpdate={onPlaybackStatusUpdate}
            onError={() =>
              setLoadError('Could not play stream. Try Save to device or check your connection.')
            }
          />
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
        onShouldStartLoadWithRequest={(req) => {
          const url = req.url || '';
          return url.includes('mediadelivery.net') || url.includes('bunny');
        }}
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
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorText: { color: '#fff', textAlign: 'center', marginBottom: 16, fontSize: 15 },
  errorBtn: { backgroundColor: '#10b981', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  errorBtnText: { color: '#0B1F3A', fontWeight: '600' },
});
