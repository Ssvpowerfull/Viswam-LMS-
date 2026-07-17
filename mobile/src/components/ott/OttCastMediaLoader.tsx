import { useEffect, useRef } from 'react';
import { MediaStreamType, useRemoteMediaClient } from 'react-native-google-cast';
import {
  isCastableStreamUrl,
  resolveCastContentType,
} from '@/src/lib/ott-cast-media';

type Props = {
  mediaUrl: string | null | undefined;
  title?: string;
  posterUrl?: string;
};

/** Loads the current stream onto the selected Chromecast device. */
export function OttCastMediaLoader({ mediaUrl, title, posterUrl }: Props) {
  const client = useRemoteMediaClient();
  const loadedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!client) {
      // Session ended - allow the next session (same or another TV) to reload media.
      loadedUrlRef.current = null;
      return;
    }
    if (!isCastableStreamUrl(mediaUrl)) return;

    const url = mediaUrl.trim();
    if (loadedUrlRef.current === url) return;

    loadedUrlRef.current = url;
    void client
      .loadMedia({
        autoplay: true,
        mediaInfo: {
          contentUrl: url,
          contentType: resolveCastContentType(url),
          streamType: MediaStreamType.BUFFERED,
          metadata: {
            type: 'movie',
            title: title || 'Video',
            images: posterUrl ? [{ url: posterUrl }] : undefined,
          },
        },
      })
      .catch(() => {
        loadedUrlRef.current = null;
      });
  }, [client, mediaUrl, title, posterUrl]);

  return null;
}
