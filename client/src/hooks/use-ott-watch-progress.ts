import { useCallback, useEffect, useRef } from "react";
import {
  postOttWatchProgress,
  type OttProgressAudience,
} from "@/lib/ott/watch-progress-api";
import { WatchProgressAccumulator } from "@/lib/ott/watch-progress-accumulator";

type Options = {
  audience: OttProgressAudience | null | undefined;
  contentId: string | null | undefined;
  title?: string;
  subjectId?: string;
};

/**
 * Reports OTT watch progress (position, duration, accumulated watch time) to the
 * role-scoped backend endpoint while a <video> element plays. Spread the returned
 * handlers onto the video element. Mount this once per (audience, contentId) pair —
 * e.g. key the parent component by contentId so it remounts on a new video and the
 * final heartbeat flushes on unmount.
 */
export function useOttWatchProgress({ audience, contentId, title, subjectId }: Options) {
  const accumulatorRef = useRef<WatchProgressAccumulator>();
  if (!accumulatorRef.current) accumulatorRef.current = new WatchProgressAccumulator();

  const optsRef = useRef({ audience, contentId, title, subjectId });
  useEffect(() => {
    optsRef.current = { audience, contentId, title, subjectId };
  }, [audience, contentId, title, subjectId]);

  const send = useCallback((decision: ReturnType<WatchProgressAccumulator["recordTimeUpdate"]>) => {
    const current = optsRef.current;
    if (!decision.shouldFlush || !current.audience || !current.contentId) return;
    void postOttWatchProgress(current.audience, {
      contentId: current.contentId,
      positionSeconds: decision.positionSeconds,
      durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta,
      title: current.title,
      subjectId: current.subjectId,
    });
  }, []);

  // Flush the old video and start a clean accumulator when content changes.
  useEffect(() => {
    accumulatorRef.current = new WatchProgressAccumulator();
    return () => send(accumulatorRef.current!.forceFlush());
  }, [audience, contentId, send]);

  const recordTimeUpdate = useCallback((positionSeconds: number, durationSeconds: number) => {
    send(accumulatorRef.current!.recordTimeUpdate(positionSeconds, durationSeconds));
  }, [send]);

  const forceFlush = useCallback((positionSeconds?: number, durationSeconds?: number) => {
    send(accumulatorRef.current!.forceFlush(positionSeconds, durationSeconds));
  }, [send]);

  const onTimeUpdate = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    recordTimeUpdate(video.currentTime || 0, video.duration || 0);
  }, [recordTimeUpdate]);

  const onPause = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    forceFlush(video.currentTime || 0, video.duration || 0);
  }, [forceFlush]);

  const onEnded = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const duration = video.duration || 0;
    forceFlush(duration, duration);
  }, [forceFlush]);

  return { onTimeUpdate, onPause, onEnded, recordTimeUpdate, forceFlush };
}
