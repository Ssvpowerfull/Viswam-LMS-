import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ViswamVideoPlayer } from '@/src/components/ViswamVideoPlayer';
import { ViswamAudioPlayer } from '@/src/components/ViswamAudioPlayer';
import {
  buildPdfBase64ChunkInjectScript,
  buildPdfWebViewHtml,
  pdfWebViewBaseUrl,
  pdfWebViewNeedsChunkedInjection,
} from '@/src/lib/pdf-webview-html';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';
import { fetchSpreadsheetPreviewHtml } from '@/src/lib/spreadsheet-preview';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video' | 'audio' | 'spreadsheet' | null;
  url: string | null;
  onClose: () => void;
  /** System browser / PDF app (parity with web “Open in new tab”). */
  openExternalUrl?: string | null;
  /** Fill available height (e.g. full-screen modal). */
  expanded?: boolean;
  /** Open in a native modal so ScrollView parents do not steal video control touches. */
  modal?: boolean;
  /** When false, parent (e.g. LearningPathPreviewModal) owns landscape lock. */
  manageOrientation?: boolean;
};

export function InlineContentPreview({
  title,
  mode,
  url,
  onClose,
  openExternalUrl,
  expanded = false,
  modal = false,
  manageOrientation = true,
}: Props) {
  const insets = useSafeAreaInsets();
  useOttLandscape(manageOrientation && (mode === 'video' || mode === 'youtube'));

  useEffect(() => {
    if (!modal) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [modal, onClose]);

  const webRef = useRef<WebView>(null);
  const [pdfLoadFailed, setPdfLoadFailed] = useState(false);
  const [spreadsheetHtml, setSpreadsheetHtml] = useState<string | null>(null);
  const [spreadsheetLoadFailed, setSpreadsheetLoadFailed] = useState(false);
  const [spreadsheetLoading, setSpreadsheetLoading] = useState(false);

  const needsChunkedPdf = mode === 'pdf' && !!url && pdfWebViewNeedsChunkedInjection(url);

  const pdfSource = useMemo(() => {
    if (mode !== 'pdf' || !url) return null;
    return { html: buildPdfWebViewHtml(url), baseUrl: pdfWebViewBaseUrl() };
  }, [mode, url]);

  useEffect(() => {
    setPdfLoadFailed(false);
    setSpreadsheetLoadFailed(false);
    setSpreadsheetHtml(null);
  }, [mode, url]);

  useEffect(() => {
    if (mode !== 'spreadsheet' || !url) return;
    let cancelled = false;
    setSpreadsheetLoading(true);
    void fetchSpreadsheetPreviewHtml(url, title)
      .then((html) => {
        if (!cancelled) setSpreadsheetHtml(html);
      })
      .catch(() => {
        if (!cancelled) setSpreadsheetLoadFailed(true);
      })
      .finally(() => {
        if (!cancelled) setSpreadsheetLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, title, url]);

  const onPdfWebViewLoad = useCallback(() => {
    if (!needsChunkedPdf || !url) return;
    const script = buildPdfBase64ChunkInjectScript(url);
    if (script) webRef.current?.injectJavaScript(script);
  }, [needsChunkedPdf, url]);

  const onPdfMessage = useCallback((_e: WebViewMessageEvent) => {
    /* reserved for future status messages from pdf html */
  }, []);

  if (!mode || !url) return null;

  const external = openExternalUrl || url;

  const immersiveVideo = expanded && (mode === 'video' || mode === 'youtube');

  const headerBar = immersiveVideo ? null : (
    <View
      style={[
        styles.bar,
        (modal || expanded) && { paddingTop: Math.max(insets.top, 10) },
      ]}
    >
      <Text style={styles.barTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.barActions}>
        {mode === 'pdf' && external ? (
          <Pressable
            onPress={() => void Linking.openURL(external)}
            hitSlop={8}
            style={styles.barBtn}
          >
            <Text style={styles.open}>Download</Text>
          </Pressable>
        ) : mode === 'spreadsheet' && external ? (
          <Pressable
            onPress={() => void Linking.openURL(external)}
            hitSlop={8}
            style={styles.barBtn}
          >
            <Text style={styles.open}>Download</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={styles.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="Close preview"
        >
          <Ionicons name="close" size={22} color={colors.emerald} />
          <Text style={styles.close}>Close</Text>
        </Pressable>
      </View>
    </View>
  );

  const media = (
    <View
      style={[
        mode === 'audio'
          ? styles.mediaStageAudio
          : mode === 'pdf' || mode === 'spreadsheet'
            ? styles.mediaStageDocument
            : styles.mediaStage,
        expanded && mode !== 'audio' && styles.mediaStageExpanded,
        expanded && mode === 'audio' && styles.mediaStageAudioExpanded,
      ]}
    >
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
          pdfLoadFailed ? (
            <View style={styles.pdfFallback}>
              <Text style={styles.pdfFallbackText}>
                Could not preview this PDF in the app. Use Download to open it.
              </Text>
              {external ? (
                <Pressable
                  onPress={() => void Linking.openURL(external)}
                  style={styles.pdfFallbackBtn}
                >
                  <Text style={styles.pdfFallbackBtnText}>Download PDF</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <WebView
              ref={webRef}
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
              onLoadEnd={onPdfWebViewLoad}
              onMessage={onPdfMessage}
              onError={() => setPdfLoadFailed(true)}
              onHttpError={() => setPdfLoadFailed(true)}
              {...(Platform.OS === 'android' ? { scalesPageToFit: true } : {})}
            />
          )
        ) : mode === 'spreadsheet' ? (
          spreadsheetLoading ? (
            <View style={styles.pdfFallback}>
              <Text style={styles.pdfFallbackText}>Loading spreadsheet…</Text>
            </View>
          ) : spreadsheetLoadFailed || !spreadsheetHtml ? (
            <View style={styles.pdfFallback}>
              <Text style={styles.pdfFallbackText}>
                Could not preview this spreadsheet in the app. Use Download to open it.
              </Text>
              {external ? (
                <Pressable
                  onPress={() => void Linking.openURL(external)}
                  style={styles.pdfFallbackBtn}
                >
                  <Text style={styles.pdfFallbackBtnText}>Download file</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <WebView
              source={{ html: spreadsheetHtml }}
              style={styles.mediaFill}
              originWhitelist={['*']}
              javaScriptEnabled={false}
              scrollEnabled
              {...(Platform.OS === 'android' ? { scalesPageToFit: true } : {})}
            />
          )
        ) : mode === 'audio' ? (
          <ViswamAudioPlayer uri={url} title={title} style={styles.mediaFill} />
        ) : (
          <ViswamVideoPlayer
            uri={url}
            title={title}
            style={styles.mediaFill}
            contentFit="contain"
            nativeControls
          />
        )}
    </View>
  );

  const floatingBack = immersiveVideo ? (
    <Pressable
      onPress={onClose}
      hitSlop={16}
      style={[styles.floatingBack, { top: Math.max(insets.top, 10) + 8 }]}
      accessibilityRole="button"
      accessibilityLabel="Go back"
    >
      <Ionicons name="chevron-back" size={26} color="#fff" />
    </Pressable>
  ) : null;

  if (modal) {
    return (
      <Modal
        visible
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={onClose}
        statusBarTranslucent={false}
      >
        <View style={[styles.modalRoot, { paddingBottom: insets.bottom }]}>
          {headerBar}
          <View style={styles.modalBody}>
            {media}
            {floatingBack}
          </View>
        </View>
      </Modal>
    );
  }

  const body = (
    <View style={[styles.wrap, expanded && styles.wrapExpanded]}>
      {headerBar}
      {media}
      {floatingBack}
    </View>
  );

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
    backgroundColor: '#000',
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
  modalBody: {
    flex: 1,
    minHeight: 0,
    backgroundColor: '#000',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surfaceMint,
    zIndex: 10,
  },
  barTitle: { flex: 1, fontWeight: '600', color: colors.text, marginRight: 8 },
  barActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  barBtn: {},
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  open: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  close: { color: colors.emerald, fontWeight: '700', fontSize: 14 },
  mediaStage: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    overflow: 'hidden',
  },
  mediaStageDocument: {
    width: '100%',
    minHeight: 420,
    flex: 1,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  mediaStageAudio: {
    width: '100%',
    minHeight: 220,
    aspectRatio: undefined,
    backgroundColor: '#0f172a',
    overflow: 'hidden',
  },
  mediaStageAudioExpanded: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'center',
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
  floatingBack: {
    position: 'absolute',
    left: 8,
    zIndex: 20,
    padding: 8,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  pdfFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.surface,
  },
  pdfFallbackText: {
    color: colors.textMuted,
    textAlign: 'center',
    fontSize: 14,
    marginBottom: spacing.md,
  },
  pdfFallbackBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.navy,
  },
  pdfFallbackBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
});
