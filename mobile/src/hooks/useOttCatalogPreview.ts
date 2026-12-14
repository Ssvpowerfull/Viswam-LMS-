import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { resolveMobileVideoPlaybackUrl } from '@/src/lib/media-url';
import {
  fetchOttCatalogPreview,
  getOttCatalogMediaSource,
  hasOttCatalogPlayableSource,
  type OttCatalogPreviewPayload,
} from '@/src/lib/super-admin/content';

export type OttCatalogPreviewRow = {
  _id: string;
  title?: string;
  fileUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  fileUrls?: string[];
};

/** Super-admin OTT catalog preview - Bunny stream + file URLs via preview API. */
export function useOttCatalogPreview() {
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMode, setPreviewMode] = useState<'video' | 'youtube' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [streamPreview, setStreamPreview] = useState<OttCatalogPreviewPayload | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const previewShellVisible = previewOpen || !!streamPreview || previewLoading;

  const closePreview = useCallback(() => {
    setPreviewOpen(false);
    setStreamPreview(null);
    setPreviewUrl(null);
    setPreviewMode(null);
    setPreviewError(null);
    setPreviewLoading(false);
  }, []);

  const beginVideoPreview = useCallback(async (file: string, title: string) => {
    setPreviewMode('video');
    setPreviewLoading(true);
    setPreviewUrl(null);
    try {
      const playable = await resolveMobileVideoPlaybackUrl(file, title);
      if (!playable) {
        setPreviewError('Could not load video preview URL');
        return;
      }
      setPreviewUrl(playable);
      setPreviewError(null);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Video preview failed');
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  const openPreview = useCallback(
    async (row: OttCatalogPreviewRow) => {
      if (!hasOttCatalogPlayableSource(row)) {
        Alert.alert(
          'No preview',
          'This video has no playable file or stream yet. Try Sync after upload.',
        );
        return;
      }

      setPreviewTitle(row.title || 'Video');
      setPreviewError(null);
      setStreamPreview(null);
      setPreviewOpen(true);
      setPreviewLoading(true);
      setPreviewUrl(null);
      setPreviewMode(null);

      const localSource = getOttCatalogMediaSource(row);
      const hasStream = Boolean(String(row.streamVideoId || '').trim());

      try {
        // Ask even without a stream id: the list may predate the Bunny upload.
        const api = await fetchOttCatalogPreview(row._id);
        if (api.code === 'STREAM_NOT_READY') {
          setPreviewError(api.message || 'Video not ready yet. Try again in a minute.');
          setPreviewLoading(false);
          return;
        }
        if (api.ok && api.data?.mode === 'stream' && api.data.playbackUrl) {
          setPreviewLoading(false);
          setStreamPreview(api.data);
          return;
        }
        if (api.ok && api.data?.mode === 'file' && api.data.playbackSource) {
          await beginVideoPreview(api.data.playbackSource, row.title || 'Video');
          return;
        }

        if (!localSource) {
          setPreviewError(
            hasStream
              ? 'Stream preview is unavailable. Deploy the latest backend, or re-upload this video.'
              : 'No video file for this item',
          );
          setPreviewLoading(false);
          return;
        }

        await beginVideoPreview(localSource, row.title || 'Video');
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : 'Preview failed');
        setPreviewLoading(false);
      }
    },
    [beginVideoPreview],
  );

  return {
    previewTitle,
    previewMode,
    previewUrl,
    previewLoading,
    previewShellVisible,
    streamPreview,
    previewError,
    openPreview,
    closePreview,
  };
}
