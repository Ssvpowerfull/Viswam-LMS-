import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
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
import { YouTubeEmbedWebView } from '@/src/components/YouTubeEmbedWebView';
import { noteModuleUsageActivity, noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';
import {
  buildPdfBase64ChunkInjectScript,
  buildPdfWebViewHtml,
  pdfWebViewBaseUrl,
  pdfWebViewNeedsChunkedInjection,
} from '@/src/lib/pdf-webview-html';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { shouldUseWebVideoFallback } from '@/src/lib/viswam-video-playback';
import { SpreadsheetPreviewView } from '@/src/components/SpreadsheetPreviewView';
import { openDocumentDownload } from '@/src/lib/save-document-download';
import { getYouTubeWatchUrl } from '@/src/lib/learning-path-content';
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
  // YouTube stays 16:9 in-frame. Landscape lock crops the embed (often off the left).
  useOttLandscape(manageOrientation && mode === 'video');

  useEffect(() => {
    if (!modal) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [modal, onClose]);

  useEffect(() => () => noteModuleUsagePlayback(false), []);

  useEffect(() => {
    if (mode !== 'youtube') return;
    noteModuleUsagePlayback(true);
    return () => noteModuleUsagePlayback(false);
  }, [mode, url]);

  const webRef = useRef<WebView>(null);
  const [pdfLoadFailed, setPdfLoadFailed] = useState(false);
  const [pdfReloadKey, setPdfReloadKey] = useState(0);
  const needsChunkedPdf = mode === 'pdf' && !!url && pdfWebViewNeedsChunkedInjection(url);

  // Always use in-app pdf.js (data URL / HTML). Google Docs gview fails on Android
  // boxes: it cannot fetch private LMS HTTP PDFs and school nets often block Google.
  const pdfSource = useMemo(() => {
    if (mode !== 'pdf' || !url) return null;
    return { html: buildPdfWebViewHtml(url), baseUrl: pdfWebViewBaseUrl() };
  }, [mode, url, pdfReloadKey]);

  useEffect(() => {
    setPdfLoadFailed(false);
  }, [mode, url, pdfReloadKey]);

  const onPdfWebViewLoad = useCallback(() => {
    if (!needsChunkedPdf || !url) return;
    const script = buildPdfBase64ChunkInjectScript(url);
    if (script) webRef.current?.injectJavaScript(script);
  }, [needsChunkedPdf, url]);

  const onPdfMessage = useCallback((e: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (data?.type === 'pdf-preview-error') {
        console.warn('[pdf-preview] WebView error:', data.message);
        setPdfLoadFailed(true);
      }
    } catch {
      /* non-JSON messages are ignored */
    }
  }, []);

  const externalTarget = openExternalUrl || url || '';
  const youtubeWatchUrl =
    mode === 'youtube' ? getYouTubeWatchUrl(openExternalUrl || url || '') || openExternalUrl || null : null;

  const openInYouTube = useCallback(() => {
    const href = youtubeWatchUrl || externalTarget;
    if (!href) return;
    const target = /^https?:\/\//i.test(href) ? href : `https://${href}`;
    void Linking.openURL(target).catch(() => {
      Alert.alert('Cannot open YouTube', 'This device could not open the YouTube link.');
    });
  }, [externalTarget, youtubeWatchUrl]);

  const openExternalDocument = useCallback(() => {
    if (!url) return;
    void openDocumentDownload(url, title).catch(() => {
      if (externalTarget) void Linking.openURL(externalTarget);
    });
  }, [externalTarget, title, url]);

  if (!mode || !url) return null;

  const external = externalTarget;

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
        {mode === 'youtube' && (youtubeWatchUrl || external) ? (
          <Pressable
            onPress={openInYouTube}
            hitSlop={8}
            style={styles.barBtn}
            accessibilityRole="button"
            accessibilityLabel="Open in YouTube"
          >
            <Ionicons name="logo-youtube" size={16} color={colors.navy} />
            <Text style={styles.open}>Open in YouTube</Text>
          </Pressable>
        ) : null}
        {mode === 'spreadsheet' && external ? (
          <Pressable
            onPress={openExternalDocument}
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
        // Video expand uses centered layout; documents need a full-height stage or
        // Android WebView collapses to 0px (blank white preview).
        expanded &&
          mode !== 'audio' &&
          mode !== 'pdf' &&
          mode !== 'spreadsheet' &&
          mode !== 'youtube' &&
          styles.mediaStageExpanded,
        mode === 'youtube' && styles.mediaStageYoutube,
        expanded && (mode === 'pdf' || mode === 'spreadsheet') && styles.mediaStageDocumentExpanded,
        expanded && mode === 'audio' && styles.mediaStageAudioExpanded,
      ]}
    >
        {mode === 'youtube' ? (
          <YouTubeEmbedWebView url={url} style={styles.mediaFill} />
        ) : mode === 'pdf' && pdfSource ? (
          pdfLoadFailed ? (
            <View style={styles.pdfFallback}>
              <Text style={styles.pdfFallbackText}>
                {Platform.isTV
                  ? 'Could not open this PDF preview on the box. Tap Retry, or ask IT to allow the LMS server. Internet can be connected while Google/CDN sites are blocked.'
                  : 'Could not preview this PDF in the app. Use Download to open it.'}
              </Text>
              <Pressable
                onPress={() => {
                  setPdfLoadFailed(false);
                  setPdfReloadKey((k) => k + 1);
                }}
                style={styles.pdfFallbackBtn}
              >
                <Text style={styles.pdfFallbackBtnText}>Retry</Text>
              </Pressable>
              {external ? (
                <Pressable
                  onPress={openExternalDocument}
                  style={[styles.pdfFallbackBtn, styles.pdfFallbackBtnSecondary]}
                >
                  <Text style={styles.pdfFallbackBtnTextSecondary}>Download PDF</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <WebView
              key={`pdf-${pdfReloadKey}`}
              ref={webRef}
              source={pdfSource}
              style={styles.mediaFillPdf}
              originWhitelist={['*']}
              allowFileAccess
              allowUniversalAccessFromFileURLs
              mixedContentMode="always"
              setSupportMultipleWindows={false}
              javaScriptEnabled
              domStorageEnabled
              scrollEnabled
              nestedScrollEnabled
              onLoadEnd={onPdfWebViewLoad}
              onMessage={onPdfMessage}
              // HTML + pdf.js reports failures via onMessage; WebView onHttpError
              // often fires for blocked CDN subresources and falsely blanks the UI.
              onError={() => setPdfLoadFailed(true)}
              {...(Platform.OS === 'android' ? { scalesPageToFit: true } : {})}
            />
          )
        ) : mode === 'spreadsheet' ? (
          <SpreadsheetPreviewView
            fileUrl={url}
            title={title}
            onDownload={external ? openExternalDocument : undefined}
            style={styles.mediaFill}
          />
        ) : mode === 'audio' ? (
          <ViswamAudioPlayer uri={url} title={title} style={styles.mediaFill} />
        ) : (
          <ViswamVideoPlayer
            uri={url}
            title={title}
            style={styles.mediaFill}
            contentFit="contain"
            nativeControls
            onPlayingChange={noteModuleUsagePlayback}
            onTimeUpdate={() => noteModuleUsageActivity()}
          />
        )}
    </View>
  );

  const floatingBack = immersiveVideo ? (
    <>
      <Pressable
        onPress={onClose}
        hitSlop={16}
        style={[styles.floatingBack, { top: Math.max(insets.top, 10) + 8 }]}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="chevron-back" size={26} color="#fff" />
      </Pressable>
      {mode === 'youtube' && (youtubeWatchUrl || external) ? (
        <Pressable
          onPress={openInYouTube}
          hitSlop={16}
          style={[styles.floatingYouTube, { top: Math.max(insets.top, 10) + 8 }]}
          accessibilityRole="button"
          accessibilityLabel="Open in YouTube"
        >
          <Ionicons name="logo-youtube" size={20} color="#fff" />
          <Text style={styles.floatingYouTubeText}>YouTube</Text>
        </Pressable>
      ) : null}
    </>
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
  barBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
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
  mediaStageYoutube: {
    width: '100%',
    aspectRatio: 16 / 9,
    minHeight: 220,
    maxHeight: '100%',
    alignSelf: 'center',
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
  mediaStageDocumentExpanded: {
    flex: 1,
    minHeight: 0,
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
  mediaStageExpandedFill: {
    flex: 1,
    aspectRatio: undefined,
    minHeight: 0,
  },
  mediaFill: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 0,
    alignSelf: 'stretch',
  },
  /** Android WebView needs flex fill - height:% alone often collapses to blank. */
  mediaFillPdf: {
    flex: 1,
    width: '100%',
    minHeight: 0,
    backgroundColor: '#525659',
  },
  floatingBack: {
    position: 'absolute',
    left: 8,
    zIndex: 20,
    padding: 8,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  floatingYouTube: {
    position: 'absolute',
    right: 8,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  floatingYouTubeText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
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
  pdfFallbackBtnSecondary: {
    marginTop: spacing.sm,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pdfFallbackBtnTextSecondary: {
    color: colors.navy,
    fontWeight: '700',
    fontSize: 14,
  },
});
