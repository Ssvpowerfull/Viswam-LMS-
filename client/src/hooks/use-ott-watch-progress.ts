import { useCallback, useEffect, useMemo } from "react";
import {
  postOttWatchProgress,
  type OttProgressAudience,
} from "@/lib/ott/watch-progress-api";
import { WatchProgressAccumulator } from "@/lib/ott/watch-progress-accumulator";
import { noteModuleUsageActivity, noteModuleUsagePlayback } from "@/hooks/use-module-usage-tracker";

import { createWatchSession } from "@/lib/ott/progress-outbox";
import { ottProgressOwner } from "@/lib/ott/progress-sync";

type Options = {
  audience: OttProgressAudience | null | undefined;
  contentId: string | null | undefined;
  title?: string;
  subjectId?: string;
  playbackMode?: "stream" | "download";
};

/**
 * Reports OTT watch progress (position, duration, accumulated watch time) to the
 * role-scoped backend endpoint while a <video> element plays. Spread the returned
 * handlers onto the video element. Each (audience, contentId) pair owns its
 * accumulator; pending time flushes on content changes, page exit and unmount.
 */
export function useOttWatchProgress({ audience, contentId, title, subjectId, playbackMode = "stream" }: Options) {
  const accumulator = useMemo(() => new WatchProgressAccumulator(), [audience, contentId, playbackMode]);

  const receipt = useMemo(createWatchSession, [accumulator]);
  const owner = useMemo(ottProgressOwner, [accumulator]);

  const send = useCallback((decision: ReturnType<WatchProgressAccumulator["recordTimeUpdate"]>) => {
    if (!decision.shouldFlush || !audience || !contentId) return;
    void postOttWatchProgress(audience, {
      contentId,
      positionSeconds: decision.positionSeconds,
      durationSeconds: decision.durationSeconds,
      watchTimeDelta: decision.delta,
      title,
      subjectId,
      playbackMode,
      ...receipt(decision.delta),
    }, owner).catch((error) => console.warn("OTT progress could not be saved:", error));
  }, [audience, contentId, title, subjectId, playbackMode, receipt, owner]);

  // Flush the old video and start a clean accumulator when content changes.
  useEffect(() => {
    const flush = () => send(accumulator.forceFlush());
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      noteModuleUsagePlayback(false);
      flush();
    };
  }, [accumulator, send]);

  const recordTimeUpdate = useCallback((positionSeconds: number, durationSeconds: number) => {
    noteModuleUsageActivity();
    send(accumulator.recordTimeUpdate(positionSeconds, durationSeconds));
  }, [accumulator, send]);

  const forceFlush = useCallback((positionSeconds?: number, durationSeconds?: number) => {
    send(accumulator.forceFlush(positionSeconds, durationSeconds));
  }, [accumulator, send]);

  const onTimeUpdate = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    recordTimeUpdate(video.currentTime || 0, duration);
  }, [recordTimeUpdate]);

  const onPlay = useCallback(() => {
    noteModuleUsagePlayback(true);
  }, []);

  const onPause = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    noteModuleUsagePlayback(false);
    forceFlush(video.currentTime || 0, duration);
  }, [forceFlush]);

  const onEnded = useCallback((e: React.SyntheticEvent<HTMLVideoElement>) => {
    const video = e.currentTarget;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : video.currentTime || 0;
    noteModuleUsagePlayback(false);
    forceFlush(duration, duration);
  }, [forceFlush]);

  return { onTimeUpdate, onPlay, onPause, onEnded, recordTimeUpdate, forceFlush };
}
