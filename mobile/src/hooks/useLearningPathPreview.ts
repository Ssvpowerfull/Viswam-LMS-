import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import {
  isOttVideoContent,
  isYoutubeContent,
  normalizeLearningPathItem,
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  getYouTubeWatchUrl,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { resolveMediaUrl } from '@/src/lib/media-url';
import type { OttAudience } from '@/src/lib/ott-api';
import { navigateToOttContent } from '@/src/lib/ott-navigation';
import {
  buildLearningPathPreviewState,
  type LearningPathPreviewState,
} from '@/src/lib/open-learning-path-preview';

type Options = {
  onOttContent?: (item: LearningPathItem) => void;
  ottAudience?: OttAudience;
};

export function useLearningPathPreview(opts?: Options) {
  const router = useRouter();
  const [preview, setPreview] = useState<LearningPathPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const ottAudience = opts?.ottAudience ?? 'student';

  const openLearningPathItem = useCallback(
    (row: LearningPathItem & { fileUrls?: string[] }) => {
      const item = normalizeLearningPathItem(row);
      if (isOttVideoContent(item)) {
        if (opts?.onOttContent) {
          opts.onOttContent(item);
          return;
        }
        const contentId = String(item._id || item.id || '').trim();
        if (!contentId) {
          Alert.alert('Cannot open', 'This Viswam OTT video has no id.');
          return;
        }
        navigateToOttContent(router, ottAudience, contentId);
        return;
      }

      const url = contentPlaybackUrl(item);
      if (url && (isYoutubeContent(item) || getYouTubeEmbedUrl(url))) {
        const watch = getYouTubeWatchUrl(url) || (url.startsWith('http') ? url : resolveMediaUrl(url));
        setPreviewLoading(false);
        setPreview({
          title: row.title || 'Content',
          mode: 'youtube',
          url: getYouTubeEmbedUrl(url) || watch,
          openExternalUrl: watch,
        });
        return;
      }

      void (async () => {
        setPreviewLoading(true);
        setPreview(null);
        try {
          const state = await buildLearningPathPreviewState(row, {
            onError: (msg) => Alert.alert('Cannot open', msg),
          });
          if (state) setPreview(state);
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : 'Could not open this item. Try again.';
          Alert.alert('Cannot open', msg);
        } finally {
          setPreviewLoading(false);
        }
      })();
    },
    [opts?.onOttContent, ottAudience, router],
  );

  const closePreview = useCallback(() => {
    setPreview(null);
    setPreviewLoading(false);
  }, []);

  return {
    preview,
    previewLoading,
    openLearningPathItem,
    closePreview,
  };
}
