import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { WebView } from 'react-native-webview';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | null;
  url: string | null;
  onClose: () => void;
};

export function InlineContentPreview({ title, mode, url, onClose }: Props) {
  if (!mode || !url) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <Text style={styles.close}>Close</Text>
        </Pressable>
      </View>
      {mode === 'youtube' ? (
        <WebView
          source={{ uri: url }}
          style={styles.web}
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
        />
      ) : mode === 'pdf' ? (
        <WebView source={{ uri: url }} style={styles.web} />
      ) : (
        <Video
          source={{ uri: url }}
          style={styles.video}
          useNativeControls
          resizeMode={ResizeMode.CONTAIN}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: spacing.md,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceMint,
  },
  barTitle: { flex: 1, fontWeight: '600', color: colors.text, marginRight: 8 },
  close: { color: colors.emerald, fontWeight: '700', fontSize: 14 },
  web: { height: 360, backgroundColor: '#000' },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
});
