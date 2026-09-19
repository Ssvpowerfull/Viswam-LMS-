import { useEffect, useRef } from 'react';
import { MediaStreamType, useRemoteMediaClient } from 'react-native-google-cast';
import {
  isCastableStreamUrl,
  isHlsCastUrl,
  resolveCastContentType,
} from '@/src/lib/ott-cast-media';

type Props = {
  mediaUrl: string | null | undefined;
  title?: string;
  posterUrl?: string;
  offlineDownload?: boolean;
};

async function loadOntoCast(
  client: NonNullable<ReturnType<typeof useRemoteMediaClient>>,
  url: string,
  title: string | undefined,
  posterUrl: string | undefined,
  streamType: (typeof MediaStreamType)[keyof typeof MediaStreamType],
) {
  await client.loadMedia({
    autoplay: true,
    mediaInfo: {
      contentUrl: url,
      contentType: resolveCastContentType(url),
      streamType,
      metadata: {
        type: 'movie',
        title: title || 'Video',
        images: posterUrl ? [{ url: posterUrl }] : undefined,
      },
    },
  });
}

/** Loads the current stream onto the selected Chromecast device. */
export function OttCastMediaLoader({ mediaUrl, title, posterUrl, offlineDownload = false }: Props) {
  const client = useRemoteMediaClient();
  const loadedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!client) {
      // Session ended - allow the next session (same or another TV) to reload media.
      loadedUrlRef.current = null;
      return;
    }
    if (!isCastableStreamUrl(mediaUrl, { deviceHosted: offlineDownload })) return;

    const url = mediaUrl.trim();
    if (loadedUrlRef.current === url) return;

    loadedUrlRef.current = url;
    // VOD (including HLS playlists) should load as BUFFERED; LIVE is a fallback only.
    const primary = MediaStreamType.BUFFERED;
    const fallback = isHlsCastUrl(url) ? MediaStreamType.LIVE : MediaStreamType.BUFFERED;

    void loadOntoCast(client, url, title, posterUrl, primary).catch(() => {
      void loadOntoCast(client, url, title, posterUrl, fallback).catch(() => {
        loadedUrlRef.current = null;
      });
    });
  }, [client, mediaUrl, title, posterUrl, offlineDownload]);

  return null;
}
