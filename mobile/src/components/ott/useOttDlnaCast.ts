import { useCallback, useEffect, useRef, useState } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import type { CastUrls } from '@/src/components/ott/OttCastMediaLoader';
import { CAST_HANDOFF_REWIND_S, type CastTvListener } from '@/src/lib/ott-cast-handoff';
import { pickDlnaMediaUrl } from '@/src/lib/dlna/dlna-core';
import { DlnaSession, discoverDlnaTvs, isDlnaAvailable, type DlnaTv } from '@/src/lib/dlna/dlna-session';
import { signedLinkExpiresSoon } from '@/src/lib/ott-link-expiry';

const KEEP_AWAKE_TAG = 'skillhour-dlna-cast';

/**
 * Samsung / LG / other DLNA smart TVs next to Chromecast (Android). Finds TVs when the player opens; a cast
 * feeds the same onTvState as Chromecast, so the phone pauses and its controls drive the TV.
 */
export function useOttDlnaCast({
  mediaUrl,
  fallbackUrl,
  title,
  posterUrl,
  refreshUrls,
  getStartTime,
  onTvState,
}: {
  mediaUrl: string | null;
  fallbackUrl?: string | null;
  title?: string;
  posterUrl?: string;
  refreshUrls?: () => Promise<CastUrls | null>;
  getStartTime?: () => number;
  onTvState?: CastTvListener;
}) {
  const canCast = isDlnaAvailable() && Boolean(onTvState) && Boolean(pickDlnaMediaUrl([mediaUrl, fallbackUrl]));
  const [tvs, setTvs] = useState<DlnaTv[]>([]);
  const [activeName, setActiveName] = useState<string | null>(null);
  const sessionRef = useRef<DlnaSession | null>(null);
  const scanRef = useRef<Promise<DlnaTv[]> | null>(null);
  const live = useRef({ mediaUrl, fallbackUrl, title, posterUrl, refreshUrls, getStartTime, onTvState });
  live.current = { mediaUrl, fallbackUrl, title, posterUrl, refreshUrls, getStartTime, onTvState };

  const scan = useCallback((): Promise<DlnaTv[]> => {
    if (!scanRef.current) {
      scanRef.current = discoverDlnaTvs()
        .catch(() => [] as DlnaTv[])
        .then((found) => {
          setTvs(found);
          return found;
        })
        .finally(() => {
          scanRef.current = null;
        });
    }
    return scanRef.current;
  }, []);

  /** The scan in progress (if any), else the last result. */
  const currentTvs = useCallback(async () => (scanRef.current ? scanRef.current : tvs), [tvs]);

  useEffect(() => {
    if (canCast) void scan();
  }, [canCast, scan]);

  const castTo = useCallback(async (tv: DlnaTv) => {
    const now = live.current;
    let urls: CastUrls = { url: now.mediaUrl || '', fallbackUrl: now.fallbackUrl || null };
    // S-02: signed links last 4 hours; get fresh ones before handing a link to the TV.
    if (now.refreshUrls && signedLinkExpiresSoon(urls.url)) {
      urls = (await now.refreshUrls().catch(() => null)) || urls;
    }
    const media = pickDlnaMediaUrl([urls.url, urls.fallbackUrl]);
    if (!media) throw new Error('This video has no MP4 link a smart TV can play.');

    sessionRef.current?.close(true);
    const session = new DlnaSession(tv, (status, lastPosition) => {
      if (status) {
        setActiveName(status.name);
        live.current.onTvState?.({
          ...status,
          play: () => session.play(),
          pause: () => session.pause(),
          seek: (seconds) => session.seek(seconds),
        });
        return;
      }
      if (sessionRef.current === session) sessionRef.current = null;
      setActiveName(null);
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      live.current.onTvState?.(null, lastPosition);
    });
    sessionRef.current = session;
    // The TV streams through this phone: keep it awake while casting.
    await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    try {
      await session.start({
        url: media,
        title: now.title,
        posterUrl: now.posterUrl,
        startTime: Math.max(0, (now.getStartTime?.() || 0) - CAST_HANDOFF_REWIND_S),
      });
    } catch (error) {
      session.close(false);
      throw error;
    }
  }, []);

  const stop = useCallback(() => sessionRef.current?.close(true), []);

  useEffect(() => () => sessionRef.current?.close(true), []);

  return { canCast, tvs, activeName, scan, currentTvs, castTo, stop };
}
