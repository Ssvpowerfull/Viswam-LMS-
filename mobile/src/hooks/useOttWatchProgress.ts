import { useCallback, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { postOttWatchProgress, type OttProgressAudience } from '@/src/lib/ott-api';
import { WatchProgressAccumulator } from '@/src/lib/ott/watch-progress-accumulator';
import { noteModuleUsageActivity, noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';

import { createWatchSession } from '@/src/lib/ott/progress-outbox';
import { ottProgressOwner } from '@/src/lib/ott/progress-sync';

type Options = {
  audience: OttProgressAudience | null | undefined;
  contentId: string | null | undefined;
  title?: string;
  subjectId?: string;
  playbackMode?: 'stream' | 'download';
};

/**
 * Reports OTT watch progress (position, duration, accumulated watch time) to the
 * role-scoped backend endpoint while a video plays. Wire `onTimeUpdate` to the
 * player's time-update event and call `forceFlush` on pause/end/close/unmount.
 * Returned handlers remain stable while the content and reporting metadata stay the same.
 */
export function useOttWatchProgress({ audience, contentId, title, subjectId, playbackMode = 'stream' }: Options) {
  const accumulator = useMemo(() => new WatchProgressAccumulator(), [audience, contentId, playbackMode]);

  const receipt = useMemo(createWatchSession, [accumulator]);
  const owner = useMemo(ottProgressOwner, [accumulator]);

  const send = useCallback((decision: ReturnType<WatchProgressAccumulator['recordTimeUpdate']>) => {
    if (!decision.shouldFlush || !audience || !contentId) return;
    const session = receipt(decision.delta);
    void owner.then((capturedOwner) => postOttWatchProgress(audience, {
      contentId,
      positionSeconds: decision.positionSeconds,
      durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta,
      title,
      subjectId,
      playbackMode,
      ...session,
    }, capturedOwner)).catch((error) => console.warn('OTT watch progress save failed:', error));
  }, [audience, contentId, title, subjectId, playbackMode, receipt, owner]);

  useEffect(() => {
    const flush = () => send(accumulator.forceFlush());
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
    });
    return () => {
      subscription.remove();
      noteModuleUsagePlayback(false);
      // Capture this content's accumulator and identity, including on navigation.
      flush();
    };
  }, [accumulator, send]);

  const onTimeUpdate = useCallback(
    (positionSeconds: number, durationSeconds: number) => {
      noteModuleUsageActivity();
      send(accumulator.recordTimeUpdate(positionSeconds, durationSeconds));
    },
    [accumulator, send],
  );

  const forceFlush = useCallback(
    (positionSeconds?: number, durationSeconds?: number) => {
      send(accumulator.forceFlush(positionSeconds, durationSeconds));
    },
    [accumulator, send],
  );

  return { onTimeUpdate, forceFlush };
}
