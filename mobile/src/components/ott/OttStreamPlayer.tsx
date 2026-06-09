import { useCallback, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';

type Props = {
  title: string;
  playbackUrl: string;
  onClose: () => void;
  onPlaybackStarted?: () => void;
};

/** Bunny Stream embed player (online streaming). */
export function OttStreamPlayer({ title, playbackUrl, onClose, onPlaybackStarted }: Props) {
  useOttLandscape(true);
  const startedRef = useRef(false);

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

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
});
