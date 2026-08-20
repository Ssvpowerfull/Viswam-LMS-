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
};

export function LearningPathPreviewModal({ preview, loading, onClose }: Props) {
  const landscapePlayback =
    !!preview && (preview.mode === 'video' || preview.mode === 'youtube');

  const handleClose = useCallback(() => {
    void restorePortraitAfterPlayback();
    onClose();
  }, [onClose]);

  if (landscapePlayback) {
    return (
      <OttPlaybackModal visible onClose={handleClose}>
        <View style={styles.landscapeRoot}>
          {preview.mode === 'youtube' && preview.url ? (
            <>
              <YouTubeEmbedWebView url={preview.url} style={styles.landscapeMedia} />
              <VideoPlayerTopChrome title={preview.title || 'YouTube'} onClose={handleClose} compact />
            </>
          ) : (
            <InlineContentPreview
              title={preview.title || ''}
              mode={preview.mode}
              url={preview.url}
              openExternalUrl={preview.openExternalUrl}
              expanded
              manageOrientation={false}
              onClose={handleClose}
            />
          )}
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
  root: { flex: 1, backgroundColor: colors.bg },
  previewShell: { flex: 1, minHeight: 0, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 14, color: colors.textMuted },
});
