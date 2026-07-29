import { useCallback, useEffect, useRef } from 'react';
import { postOttWatchProgress, type OttProgressAudience } from '@/src/lib/ott-api';
import { WatchProgressAccumulator } from '@/src/lib/ott/watch-progress-accumulator';

type Options = {
  audience: OttProgressAudience | null | undefined;
  contentId: string | null | undefined;
  title?: string;
  subjectId?: string;
};

/**
 * Reports OTT watch progress (position, duration, accumulated watch time) to the
 * role-scoped backend endpoint while a video plays. Wire `onTimeUpdate` to the
 * player's time-update event and call `forceFlush` on pause/end/close/unmount.
 * Returned handlers keep a stable identity across renders (safe as a useCallback/useEffect dep).
 */
export function useOttWatchProgress({ audience, contentId, title, subjectId }: Options) {
  const accumulatorRef = useRef<WatchProgressAccumulator | undefined>(undefined);
  if (!accumulatorRef.current) accumulatorRef.current = new WatchProgressAccumulator();

  const optsRef = useRef({ audience, contentId, title, subjectId });
  useEffect(() => {
    optsRef.current = { audience, contentId, title, subjectId };
  }, [audience, contentId, title, subjectId]);

  // New video/content — start its accumulator fresh (old content already flushed by its own cleanup).
  useEffect(() => {
    accumulatorRef.current = new WatchProgressAccumulator();
  }, [audience, contentId]);

  const send = useCallback((decision: ReturnType<WatchProgressAccumulator['recordTimeUpdate']>) => {
    const { audience: a, contentId: c, title: t, subjectId: s } = optsRef.current;
    if (!decision.shouldFlush || !a || !c) return;
    void postOttWatchProgress(a, {
      contentId: c,
      positionSeconds: decision.positionSeconds,
      durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta,
      title: t,
      subjectId: s,
    });
  }, []);

  const onTimeUpdate = useCallback(
    (positionSeconds: number, durationSeconds: number) => {
      send(accumulatorRef.current!.recordTimeUpdate(positionSeconds, durationSeconds));
    },
    [send],
  );

  const forceFlush = useCallback(
    (positionSeconds?: number, durationSeconds?: number) => {
      send(accumulatorRef.current!.forceFlush(positionSeconds, durationSeconds));
    },
    [send],
  );

  return { onTimeUpdate, forceFlush };
}
