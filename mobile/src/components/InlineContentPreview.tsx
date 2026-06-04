import { useMemo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { WebView } from 'react-native-webview';
import { buildPdfWebViewHtml, pdfWebViewBaseUrl } from '@/src/lib/pdf-webview-html';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | null;
  url: string | null;
  onClose: () => void;
  /** System browser / PDF app (parity with web “Open in new tab”). */
  openExternalUrl?: string | null;
};

export function InlineContentPreview({
  title,
  mode,
  url,
  onClose,
  openExternalUrl,
}: Props) {
  const pdfSource = useMemo(() => {
    if (mode !== 'pdf' || !url) return null;
    return { html: buildPdfWebViewHtml(url), baseUrl: pdfWebViewBaseUrl() };
  }, [mode, url]);

  if (!mode || !url) return null;

  const external = openExternalUrl || url;

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.barActions}>
          {external && external !== url ? (
            <Pressable
              onPress={() => void Linking.openURL(external)}
              hitSlop={8}
              style={styles.barBtn}
            >
              <Text style={styles.open}>Open file</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>Close</Text>
          </Pressable>
        </View>
      </View>
      {mode === 'youtube' ? (
        <WebView
          source={{ uri: url }}
          style={styles.web}
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
        />
      ) : mode === 'pdf' && pdfSource ? (
        <WebView
          source={pdfSource}
          style={styles.web}
          originWhitelist={['*']}
          allowFileAccess
          allowUniversalAccessFromFileURLs
          mixedContentMode="always"
          setSupportMultipleWindows={false}
          javaScriptEnabled
          domStorageEnabled
          {...(Platform.OS === 'android' ? { scalesPageToFit: true } : {})}
        />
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
  barActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  barBtn: {},
  open: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  close: { color: colors.emerald, fontWeight: '700', fontSize: 14 },
  web: { height: 420, backgroundColor: '#000' },
  video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
});
