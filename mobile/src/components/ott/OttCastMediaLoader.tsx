import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  MediaPlayerIdleReason,
  MediaPlayerState,
  MediaStreamType,
  useCastDevice,
  useMediaStatus,
  useRemoteMediaClient,
  useStreamPosition,
} from 'react-native-google-cast';
import { CAST_HANDOFF_REWIND_S, type CastTvListener } from '@/src/lib/ott-cast-handoff';
import {
  isCastableStreamUrl,
  isHlsCastUrl,
  resolveCastContentType,
} from '@/src/lib/ott-cast-media';
import { signedLinkExpiresSoon } from '@/src/lib/ott-link-expiry';

export type CastUrls = { url: string; fallbackUrl: string | null };

type Props = {
  mediaUrl: string | null | undefined;
  /** Second URL, used only when mediaUrl fails to load (Bunny HLS playlist). */
  fallbackUrl?: string | null;
  title?: string;
  posterUrl?: string;
  offlineDownload?: boolean;
  /** S-02: fresh signed links for the view already in progress (null when the server refuses). */
  refreshUrls?: () => Promise<CastUrls | null>;
  /** NEW-CAST-01: the phone player's position; the TV starts there. */
  getStartTime?: () => number;
};

/** C-03: a short code the user can quote to support; never a raw error. */
type CastErrorCode = 'LOAD_FAILED' | 'TV_ERROR' | 'LINK_EXPIRED';

const CAST_ERROR_TEXT: Record<CastErrorCode, string> = {
  LOAD_FAILED: "The TV couldn't start this video. Check that the TV and phone are on the same Wi‑Fi.",
  TV_ERROR: 'The TV reported a playback error.',
  LINK_EXPIRED: "The video link expired and couldn't be renewed. Start the video again on your phone.",
};

async function loadOntoCast(
  client: NonNullable<ReturnType<typeof useRemoteMediaClient>>,
  url: string,
  title: string | undefined,
  posterUrl: string | undefined,
  streamType: (typeof MediaStreamType)[keyof typeof MediaStreamType],
  startTime: number,
) {
  await client.loadMedia({
    autoplay: true,
    startTime,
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
  startTime: number,
  isCancelled: () => boolean,
): Promise<void> {
  const primary = MediaStreamType.BUFFERED;
  const alternate = isHlsCastUrl(url) ? MediaStreamType.LIVE : MediaStreamType.BUFFERED;
  try {
    await loadOntoCast(client, url, title, posterUrl, primary, startTime);
  } catch (err) {
    if (alternate === primary || isCancelled()) throw err;
    // A LIVE stream has no position to start from.
    await loadOntoCast(client, url, title, posterUrl, alternate, 0);
  }
}

/** Loads the current stream onto the selected Chromecast device. */
export function OttCastMediaLoader({
  mediaUrl,
  fallbackUrl,
  title,
  posterUrl,
  offlineDownload = false,
  refreshUrls,
  getStartTime,
}: Props) {
  const client = useRemoteMediaClient();
  const getStartTimeRef = useRef(getStartTime);
  getStartTimeRef.current = getStartTime;
  const loadedRef = useRef<{ client: typeof client; key: string } | null>(null);
  const errorShownRef = useRef(false);
  /** One TV-error alert per load: the TV repeats idleReason=ERROR on every later status update. */
  const tvErrorReportedRef = useRef(false);
  const [attempt, setAttempt] = useState(0);

  const showCastError = useCallback((code: CastErrorCode) => {
    if (errorShownRef.current) return;
    errorShownRef.current = true;
    Alert.alert("Couldn't play on the TV", `${CAST_ERROR_TEXT[code]}\n\nCode: ${code}`, [
      { text: 'Close', style: 'cancel', onPress: () => { errorShownRef.current = false; } },
      {
        text: 'Retry',
        onPress: () => {
          errorShownRef.current = false;
          loadedRef.current = null;
          setAttempt((n) => n + 1);
        },
      },
    ]);
  }, []);

  // C-03: the TV can accept the load and fail later (bad stream, expired link) — surface that too.
  useEffect(() => {
    if (!client) return;
    const sub = client.onMediaStatusUpdated((status) => {
      if (status?.idleReason !== MediaPlayerIdleReason.ERROR || tvErrorReportedRef.current) return;
      tvErrorReportedRef.current = true;
      showCastError('TV_ERROR');
    });
    return () => sub.remove();
  }, [client, showCastError]);

  useEffect(() => {
    if (!client) {
      // Session ended - allow the next session (same or another TV) to reload media.
      loadedRef.current = null;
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
    if (loadedRef.current?.client === client && loadedRef.current.key === loadKey) return;
    const load = { client, key: loadKey };
    loadedRef.current = load;
    let cancelled = false;
    let loaded = false;
    errorShownRef.current = false;
    tvErrorReportedRef.current = false;

    void (async () => {
      let urls: CastUrls = { url, fallbackUrl: nextFallback };
      // S-02: signed links last 4 hours; a retry/reconnect after that must not reuse the dead link.
      if (refreshUrls && signedLinkExpiresSoon(url)) {
        const fresh = await refreshUrls().catch(() => null);
        if (cancelled) return;
        if (!fresh) {
          loadedRef.current = null;
          showCastError('LINK_EXPIRED');
          return;
        }
        urls = fresh;
      }
      const candidates = urls.fallbackUrl ? [urls.url, urls.fallbackUrl] : [urls.url];
      const startTime = Math.max(0, (getStartTimeRef.current?.() || 0) - CAST_HANDOFF_REWIND_S);
      for (const candidate of candidates) {
        if (signedLinkExpiresSoon(candidate, Date.now(), 0)) continue;
        if (cancelled) return;
        try {
          await loadCastCandidate(client, candidate, title, posterUrl, startTime, () => cancelled);
          loaded = true;
          return;
        } catch {
          // try the next candidate; the message below covers all of them failing
        }
      }
      if (cancelled) return;
      loadedRef.current = null;
      showCastError('LOAD_FAILED');
    })();
    return () => {
      cancelled = true;
      if (!loaded && loadedRef.current === load) loadedRef.current = null;
    };
  }, [client, mediaUrl, fallbackUrl, title, posterUrl, offlineDownload, refreshUrls, attempt, showCastError]);

  return null;
}

/**
 * NEW-CAST-01: reports what the TV is doing to the phone player (position, length, playing) with remote
 * controls, and the TV's last position when the session ends. Render only where the Cast module exists.
 */
export function OttCastTvBridge({
  onTvState,
  getStartTime,
}: {
  onTvState: CastTvListener;
  getStartTime?: () => number;
}) {
  const client = useRemoteMediaClient();
  const status = useMediaStatus();
  const streamPosition = useStreamPosition(1);
  const device = useCastDevice();
  const lastPositionRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const onTvStateRef = useRef(onTvState);
  onTvStateRef.current = onTvState;
  const getStartTimeRef = useRef(getStartTime);
  getStartTimeRef.current = getStartTime;

  useEffect(() => {
    if (client || !activeRef.current) return;
    // A brief route suspension can clear the client without ending playback.
    const timer = setTimeout(() => {
      activeRef.current = false;
      onTvStateRef.current(null, lastPositionRef.current);
      lastPositionRef.current = null;
    }, 1500);
    return () => clearTimeout(timer);
  }, [client]);

  useEffect(() => {
    if (!client) return;
    activeRef.current = true;
    // Until the TV reports, it is loading at the phone's spot.
    const position =
      streamPosition ??
      status?.streamPosition ??
      lastPositionRef.current ??
      Math.max(0, (getStartTimeRef.current?.() || 0) - CAST_HANDOFF_REWIND_S);
    lastPositionRef.current = position;
    onTvStateRef.current({
      name: device?.friendlyName || 'TV',
      position,
      duration: status?.mediaInfo?.streamDuration || 0,
      playing: status?.playerState === MediaPlayerState.PLAYING,
      play: () => void client.play().catch(() => undefined),
      pause: () => void client.pause().catch(() => undefined),
      seek: (seconds) => void client.seek({ position: Math.max(0, seconds) }).catch(() => undefined),
    });
  }, [client, status, streamPosition, device]);

  return null;
}
