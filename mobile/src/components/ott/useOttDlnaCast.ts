import { Alert } from 'react-native';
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
  const [activeName, setActiveName] = useState<string | null>(null);
  const [volume, setVolume] = useState<number>();
  const sessionRef = useRef<DlnaSession | null>(null);
  const scanRef = useRef<Promise<DlnaTv[]> | null>(null);
  const cache = useRef<{ at: number; tvs: DlnaTv[] }>({ at: 0, tvs: [] });
  const connecting = useRef(false);
  const mounted = useRef(true);
  const live = useRef({ mediaUrl, fallbackUrl, title, posterUrl, refreshUrls, getStartTime, onTvState });
  live.current = { mediaUrl, fallbackUrl, title, posterUrl, refreshUrls, getStartTime, onTvState };

  const scan = useCallback(() => {
    if (scanRef.current) return scanRef.current;
    let publish!: (list: DlnaTv[]) => void;
    const first = new Promise<DlnaTv[]>(resolve => { publish = resolve; });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest: DlnaTv[] = [];
    scanRef.current = first;
    void discoverDlnaTvs(3500, list => {
      latest = list;
      // Coalesce TVs answering together without waiting on slow descriptions.
      timer ??= setTimeout(() => publish(latest), 250);
    }).catch(() => latest).then(list => {
      if (timer) clearTimeout(timer);
      cache.current = { at: Date.now(), tvs: list };
      publish(list);
      scanRef.current = null;
    });
    return first;
  }, []);

  const currentTvs = useCallback(() => {
    const recent = cache.current;
    const fresh = scan();
    return recent.tvs.length && Date.now() - recent.at < 5000 ? Promise.resolve(recent.tvs) : fresh;
  }, [scan]);

  useEffect(() => {
    if (canCast) void scan();
  }, [canCast, scan]);

  const connect = useCallback(async (tv: DlnaTv) => {
    const now = live.current;
    let media = pickDlnaMediaUrl([now.mediaUrl, now.fallbackUrl]);
    // S-02: signed links last 4 hours; get fresh ones before handing a link to the TV.
    if (now.refreshUrls && signedLinkExpiresSoon(media)) {
      const fresh = await now.refreshUrls().catch(() => null);
      if (!fresh) {
        throw new Error("The video link expired and couldn't be renewed. Start the video again on your phone.");
      }
      media = pickDlnaMediaUrl([fresh.url, fresh.fallbackUrl]);
    }
    if (signedLinkExpiresSoon(media, Date.now(), 0)) throw new Error("Refresh the video before casting.");
    if (!media) throw new Error('This video has no MP4 link a smart TV can play.');

    if (!mounted.current) return;
    const session = new DlnaSession(tv, (status, lastPosition) => {
      if (sessionRef.current !== session || !mounted.current) return;
      if (status) {
        setActiveName(status.name);
        setVolume(status.volume);
        live.current.onTvState?.({
          ...status,
          setVolume: status.volume == null ? undefined : (level) => session.setVolume(level),
          play: () => session.play(),
          pause: () => session.pause(),
          seek: (seconds) => session.seek(seconds),
        });
        return;
      }
      if (sessionRef.current === session) sessionRef.current = null;
      setActiveName(null);
      setVolume(undefined);
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      live.current.onTvState?.(null, lastPosition);
    }, () => Alert.alert('TV control', 'The TV did not accept this command.'));
    sessionRef.current = session;
    // The TV streams through this phone: keep it awake while casting.
    await activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    try {
      if (!mounted.current || sessionRef.current !== session) {
        deactivateKeepAwake(KEEP_AWAKE_TAG);
        return;
      }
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

  const castTo = useCallback(async (tv: DlnaTv) => {
    if (connecting.current || sessionRef.current || !mounted.current) return;
    connecting.current = true;
    live.current.onTvState?.(null, null, 'connecting');
    try {
      await connect(tv);
    } catch (error) {
      if (mounted.current) live.current.onTvState?.(null, null, 'cancelled');
      throw error;
    } finally {
      connecting.current = false;
    }
  }, [connect]);

  const stop = useCallback(() => sessionRef.current?.close(true), []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (sessionRef.current) {
        sessionRef.current.close(true);
        sessionRef.current = null;
        deactivateKeepAwake(KEEP_AWAKE_TAG);
      }
    };
  }, []);

  const adjustVolume = (delta: number) => {
    if (volume != null) sessionRef.current?.setVolume(volume + delta);
  };
  return { canCast, activeName, volume, adjustVolume, currentTvs, castTo, stop };
}
