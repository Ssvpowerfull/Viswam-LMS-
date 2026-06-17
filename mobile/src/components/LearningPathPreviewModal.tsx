import { useCallback } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import { restorePortraitAfterPlayback } from '@/src/lib/app-orientation';
import type { LearningPathPreviewState } from '@/src/lib/open-learning-path-preview';
import { colors, spacing } from '@/src/theme';

type Props = {
  preview: LearningPathPreviewState | null;
  loading: boolean;
  onClose: () => void;
};

export function LearningPathPreviewModal({ preview, loading, onClose }: Props) {
  const isPlayback =
    !!preview && (preview.mode === 'video' || preview.mode === 'youtube');
  const immersiveVideo =
    !!preview && (preview.mode === 'video' || preview.mode === 'youtube');
  useOttLandscape(isPlayback);

  const handleClose = useCallback(() => {
    void restorePortraitAfterPlayback();
    onClose();
  }, [onClose]);

  return (
    <Modal
      visible={!!preview || loading}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (!loading) handleClose();
      }}
    >
      <SafeAreaView
        style={[styles.root, immersiveVideo && styles.rootImmersive]}
        edges={immersiveVideo ? [] : ['bottom']}
      >
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="large" color={colors.emerald} />
            <Text style={styles.loadingText}>Loading preview…</Text>
          </View>
        ) : (
          <View style={[styles.previewShell, immersiveVideo && styles.previewShellImmersive]}>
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
  root: { flex: 1, backgroundColor: colors.bg },
  rootImmersive: { backgroundColor: '#000' },
  previewShell: { flex: 1, minHeight: 0, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  previewShellImmersive: { paddingHorizontal: 0, paddingBottom: 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 14, color: colors.textMuted },
});
