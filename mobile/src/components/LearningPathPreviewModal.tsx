import { useCallback } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { OttPlaybackModal } from '@/src/components/ott/OttPlaybackModal';
import { VideoPlayerTopChrome } from '@/src/components/VideoPlayerTopChrome';
import { YouTubeEmbedWebView } from '@/src/components/YouTubeEmbedWebView';
import { restorePortraitAfterPlayback } from '@/src/lib/app-orientation';
import type { LearningPathPreviewState } from '@/src/lib/open-learning-path-preview';
import { colors, spacing } from '@/src/theme';

type Props = {
  preview: LearningPathPreviewState | null;
  loading: boolean;
  onClose: () => void;
  /** True while a video/youtube open is resolving — open landscape shell immediately. */
  landscapePending?: boolean;
};

export function LearningPathPreviewModal({
  preview,
  loading,
  onClose,
  landscapePending = false,
}: Props) {
  const landscapePlayback =
    landscapePending ||
    (!!preview && (preview.mode === 'video' || preview.mode === 'youtube'));

  const handleClose = useCallback(() => {
    void restorePortraitAfterPlayback();
    onClose();
  }, [onClose]);

  if (landscapePlayback) {
    return (
      <OttPlaybackModal visible onClose={handleClose}>
        <View style={styles.landscapeRoot}>
          {loading && !preview ? (
            <View style={styles.landscapeLoading}>
              <ActivityIndicator size="large" color={colors.emerald} />
              <Text style={styles.landscapeLoadingText}>Loading video…</Text>
              <VideoPlayerTopChrome title="Video" onClose={handleClose} compact />
            </View>
          ) : preview?.mode === 'youtube' && preview.url ? (
            <>
              <YouTubeEmbedWebView url={preview.url} style={styles.landscapeMedia} />
              <VideoPlayerTopChrome title={preview.title || 'YouTube'} onClose={handleClose} compact />
            </>
          ) : preview ? (
            <InlineContentPreview
              title={preview.title || ''}
              mode={preview.mode}
              url={preview.url}
              openExternalUrl={preview.openExternalUrl}
              expanded
              manageOrientation={false}
              onClose={handleClose}
            />
          ) : null}
        </View>
      </OttPlaybackModal>
    );
  }

  return (
    <Modal
      visible={!!preview || loading}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.root} edges={['bottom']}>
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.emerald} />
            <Text style={styles.loadingText}>Loading preview…</Text>
          </View>
        ) : (
          <View style={styles.previewShell}>
            <InlineContentPreview
              title={preview?.title || ''}
              mode={preview?.mode ?? null}
              url={preview?.url ?? null}
              openExternalUrl={preview?.openExternalUrl}
              expanded
              manageOrientation={false}
              onClose={handleClose}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  landscapeRoot: { flex: 1, minHeight: 0, backgroundColor: '#000' },
  landscapeMedia: { flex: 1, width: '100%', height: '100%', backgroundColor: '#000' },
  landscapeLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#000',
  },
  landscapeLoadingText: { fontSize: 14, color: 'rgba(255,255,255,0.7)' },
  root: { flex: 1, backgroundColor: colors.bg },
  previewShell: { flex: 1, minHeight: 0, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 14, color: colors.textMuted },
});
