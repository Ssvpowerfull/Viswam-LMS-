import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import {
  isOttVideoContent,
  isYoutubeContent,
  isLearningPathVideoContent,
  isVideoContent,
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
import { beginLandscapePlayback } from '@/src/lib/app-orientation';

type Options = {
  onOttContent?: (item: LearningPathItem) => void;
  ottAudience?: OttAudience;
};

export function useLearningPathPreview(opts?: Options) {
  const router = useRouter();
  const [preview, setPreview] = useState<LearningPathPreviewState | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  /** True while a video/youtube open is in flight — keeps landscape shell during load. */
  const [landscapePending, setLandscapePending] = useState(false);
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
        void beginLandscapePlayback();
        navigateToOttContent(router, ottAudience, contentId);
        return;
      }

      const url = contentPlaybackUrl(item);
      if (url && (isYoutubeContent(item) || getYouTubeEmbedUrl(url))) {
        const watch = getYouTubeWatchUrl(url) || (url.startsWith('http') ? url : resolveMediaUrl(url));
        setLandscapePending(true);
        void beginLandscapePlayback();
        setPreviewLoading(false);
        setPreview({
          title: row.title || 'Content',
          mode: 'youtube',
          url: watch,
          openExternalUrl: watch,
        });
        return;
      }

      const willPlayLandscape =
        isLearningPathVideoContent(item) || isVideoContent(item);

      void (async () => {
        if (willPlayLandscape) {
          setLandscapePending(true);
          void beginLandscapePlayback();
        } else {
          setLandscapePending(false);
        }
        setPreviewLoading(true);
        setPreview(null);
        try {
          const state = await buildLearningPathPreviewState(row, {
            onError: (msg) => Alert.alert('Cannot open', msg),
          });
          if (state) {
            const isLandscapeMode = state.mode === 'video' || state.mode === 'youtube';
            setLandscapePending(isLandscapeMode);
            if (isLandscapeMode) void beginLandscapePlayback();
            setPreview(state);
          } else {
            setLandscapePending(false);
          }
        } catch (err) {
          setLandscapePending(false);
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
    setLandscapePending(false);
  }, []);

  return {
    preview,
    previewLoading,
    landscapePending,
    openLearningPathItem,
    closePreview,
  };
}
