import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { useOttLandscape } from '@/src/hooks/useOttLandscape';
import type { LearningPathPreviewState } from '@/src/lib/open-learning-path-preview';
import { colors, spacing } from '@/src/theme';

type Props = {
  preview: LearningPathPreviewState | null;
  loading: boolean;
  onClose: () => void;
};

export function LearningPathPreviewModal({ preview, loading, onClose }: Props) {
  const isPlayback = !!preview && (preview.mode === 'video' || preview.mode === 'youtube');
  useOttLandscape(isPlayback);

  return (
    <Modal
      visible={!!preview || loading}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={() => {
        if (!loading) onClose();
      }}
    >
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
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
              onClose={onClose}
            />
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  previewShell: { flex: 1, minHeight: 0, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 14, color: colors.textMuted },
});
