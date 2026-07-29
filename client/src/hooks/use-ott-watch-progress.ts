import { useEffect, useRef } from "react";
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

  const send = (decision: ReturnType<WatchProgressAccumulator["recordTimeUpdate"]>) => {
    if (!decision.shouldFlush || !audience || !contentId) return;
    void postOttWatchProgress(audience, {
      contentId,
      positionSeconds: decision.positionSeconds,
      durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta,
      title,
      subjectId,
    });
  };

  // Final heartbeat when the video/content changes or the player unmounts.
  useEffect(() => {
    return () => send(accumulatorRef.current!.forceFlush());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, contentId]);

  const onTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    send(accumulatorRef.current!.recordTimeUpdate(video.currentTime || 0, video.duration || 0));
  };

  const onPause = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    send(accumulatorRef.current!.forceFlush(video.currentTime || 0, video.duration || 0));
  };

  const onEnded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const duration = video.duration || 0;
    send(accumulatorRef.current!.forceFlush(duration, duration));
  };

  return { onTimeUpdate, onPause, onEnded };
}
