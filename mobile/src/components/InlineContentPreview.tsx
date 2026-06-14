import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Video, ResizeMode, type AVPlaybackStatus } from 'expo-av';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildPdfWebViewHtml, pdfWebViewBaseUrl } from '@/src/lib/pdf-webview-html';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | null;
  url: string | null;
  onClose: () => void;
  /** System browser / PDF app (parity with web “Open in new tab”). */
  openExternalUrl?: string | null;
  /** Fill available height (e.g. full-screen modal). */
  expanded?: boolean;
  /** Open in a native modal so ScrollView parents do not steal video control touches. */
  modal?: boolean;
};

export function InlineContentPreview({
  title,
  mode,
  url,
  onClose,
  openExternalUrl,
  expanded = false,
  modal = false,
}: Props) {
  const videoRef = useRef<Video>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useOttLandscape(mode === 'video');

  const pdfSource = useMemo(() => {
    if (mode !== 'pdf' || !url) return null;
    return { html: buildPdfWebViewHtml(url), baseUrl: pdfWebViewBaseUrl() };
  }, [mode, url]);

  useEffect(() => {
    setIsPlaying(false);
  }, [mode, url]);

  const onVideoStatus = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;
    setIsPlaying(status.isPlaying);
  }, []);

  const togglePlayback = useCallback(async () => {
    const ref = videoRef.current;
    if (!ref) return;
    try {
      const status = await ref.getStatusAsync();
      if (!status.isLoaded) return;
      if (status.isPlaying) {
        await ref.pauseAsync();
        setIsPlaying(false);
      } else {
        await ref.playAsync();
        setIsPlaying(true);
      }
    } catch {
      /* native controls remain available */
    }
  }, []);

  if (!mode || !url) return null;

  const external = openExternalUrl || url;

  const body = (
    <View style={[styles.wrap, expanded && styles.wrapExpanded, modal && styles.wrapModal]}>
      <View style={styles.bar}>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.barActions}>
          {mode === 'video' ? (
            <Pressable onPress={() => void togglePlayback()} hitSlop={8} style={styles.barBtn}>
              <Text style={styles.open}>{isPlaying ? 'Pause' : 'Play'}</Text>
            </Pressable>
          ) : null}
          {mode === 'pdf' && external ? (
            <Pressable
              onPress={() => void Linking.openURL(external)}
              hitSlop={8}
              style={styles.barBtn}
            >
              <Text style={styles.open}>Open in browser</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} hitSlop={8}>
            <Text style={styles.close}>Close</Text>
          </Pressable>
        </View>
      </View>
      <View style={[styles.mediaStage, expanded && styles.mediaStageExpanded]}>
        {mode === 'youtube' ? (
          <WebView
            source={{ uri: url }}
            style={styles.mediaFill}
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction={false}
            scrollEnabled={false}
            bounces={false}
          />
        ) : mode === 'pdf' && pdfSource ? (
          <WebView
            source={pdfSource}
            style={styles.mediaFill}
            originWhitelist={['*']}
            allowFileAccess
            allowUniversalAccessFromFileURLs
            mixedContentMode="always"
            setSupportMultipleWindows={false}
            javaScriptEnabled
            domStorageEnabled
            scrollEnabled
            {...(Platform.OS === 'android' ? { scalesPageToFit: true } : {})}
          />
        ) : (
          <Video
            ref={videoRef}
            source={{ uri: url }}
            style={styles.mediaFill}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            onPlaybackStatusUpdate={onVideoStatus}
          />
        )}
      </View>
    </View>
  );

  if (modal) {
    return (
      <Modal visible animationType="slide" onRequestClose={onClose}>
        <SafeAreaView style={styles.modalRoot} edges={['top', 'bottom']}>
          {body}
        </SafeAreaView>
      </Modal>
    );
  }

  return body;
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
  wrapExpanded: {
    flex: 1,
    marginTop: 0,
    minHeight: 0,
    borderRadius: radius.lg,
  },
  wrapModal: {
    flex: 1,
    marginTop: 0,
    borderRadius: 0,
    borderWidth: 0,
  },
  modalRoot: {
    flex: 1,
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
  mediaStage: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  mediaStageExpanded: {
    flex: 1,
    aspectRatio: undefined,
    minHeight: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaFill: {
    width: '100%',
    height: '100%',
  },
});
