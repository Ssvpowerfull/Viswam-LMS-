import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import type { LearningPathItem } from '@/src/lib/learning-path-content';
import {
  buildLearningPathPreviewState,
  type LearningPathPreviewState,
} from '@/src/lib/open-learning-path-preview';

type Options = {
  onOtt?: () => void;
};

export function useLearningPathPreview(opts?: Options) {
  const [preview, setPreview] = useState<LearningPathPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const openLearningPathItem = useCallback(
    (row: LearningPathItem & { fileUrls?: string[] }) => {
      void (async () => {
        setPreviewLoading(true);
        setPreview(null);
        const state = await buildLearningPathPreviewState(row, {
          onOtt: opts?.onOtt,
          onError: (msg) => Alert.alert('Cannot open', msg),
        });
        setPreviewLoading(false);
        if (state) setPreview(state);
      })();
    },
    [opts?.onOtt],
  );

  const closePreview = useCallback(() => setPreview(null), []);

  return {
    preview,
    previewLoading,
    openLearningPathItem,
    closePreview,
  };
}
