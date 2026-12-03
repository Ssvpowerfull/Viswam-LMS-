import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { MediaStreamType, useRemoteMediaClient } from 'react-native-google-cast';
import {
  isCastableStreamUrl,
  isHlsCastUrl,
  resolveCastContentType,
} from '@/src/lib/ott-cast-media';

type Props = {
  mediaUrl: string | null | undefined;
  /** Second URL, used only when mediaUrl fails to load (Bunny HLS playlist). */
  fallbackUrl?: string | null;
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

async function loadCastCandidate(
  client: NonNullable<ReturnType<typeof useRemoteMediaClient>>,
  url: string,
  title: string | undefined,
  posterUrl: string | undefined,
): Promise<void> {
  const primary = MediaStreamType.BUFFERED;
  const alternate = isHlsCastUrl(url) ? MediaStreamType.LIVE : MediaStreamType.BUFFERED;
  try {
    await loadOntoCast(client, url, title, posterUrl, primary);
  } catch (err) {
    if (alternate === primary) throw err;
    await loadOntoCast(client, url, title, posterUrl, alternate);
  }
}

/** Loads the current stream onto the selected Chromecast device. */
export function OttCastMediaLoader({
  mediaUrl,
  fallbackUrl,
  title,
  posterUrl,
  offlineDownload = false,
}: Props) {
  const client = useRemoteMediaClient();
  const loadedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!client) {
      // Session ended - allow the next session (same or another TV) to reload media.
      loadedKeyRef.current = null;
      return;
    }
    if (!isCastableStreamUrl(mediaUrl, { deviceHosted: offlineDownload })) return;

    const url = mediaUrl.trim();
    const nextFallback =
      fallbackUrl &&
      isCastableStreamUrl(fallbackUrl, { deviceHosted: offlineDownload }) &&
      fallbackUrl.trim() !== url
        ? fallbackUrl.trim()
        : null;
    const loadKey = `${url}|${nextFallback || ''}`;
    if (loadedKeyRef.current === loadKey) return;

    loadedKeyRef.current = loadKey;
    const candidates = nextFallback ? [url, nextFallback] : [url];

    void (async () => {
      let lastError: unknown;
      for (const candidate of candidates) {
        try {
          await loadCastCandidate(client, candidate, title, posterUrl);
          return;
        } catch (err) {
          lastError = err;
        }
      }
      loadedKeyRef.current = null;
      if (lastError && nextFallback) {
        Alert.alert('Cast', 'Could not cast this video. Check the TV connection and try again.');
      }
    })();
  }, [client, mediaUrl, fallbackUrl, title, posterUrl, offlineDownload]);

  return null;
}
