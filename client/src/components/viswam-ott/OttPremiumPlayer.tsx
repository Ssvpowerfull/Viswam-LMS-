import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useLocation } from "wouter";
import {
  Maximize,
  Zap,
  FileQuestion,
  BookOpen,
  Paperclip,
  MessageCircle,
  Lock,
} from "lucide-react";
import { SecureStreamVideo } from "@/components/eduott/SecureStreamVideo";
import { extractYouTubeId, getEduOTTPlaybackUrl } from "@/lib/eduott-video-utils";
import type { OttVideo } from "@/lib/ott/types";
import { getWatchProgress, saveWatchProgress } from "@/lib/ott/storage";
import { fetchServerProgressMap } from "@/lib/ott/api";
import { useOttWatchProgress } from "@/hooks/use-ott-watch-progress";
import type { OttProgressAudience } from "@/lib/ott/watch-progress-api";
import { OttTopBar } from "./OttTopBar";
import { OttBottomNav } from "./OttBottomNav";
import { useModuleUsageIframePlayback } from "@/hooks/use-module-usage-tracker";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function ottAudienceFromRole(): OttProgressAudience {
  const role = String(localStorage.getItem("userRole") || "student").toLowerCase();
  if (role === "admin") return "admin";
  if (role === "teacher") return "teacher";
  if (role === "super-admin" || role === "superadmin") return "super-admin";
  return "student";
}

function saneDuration(playerDuration: number, fallbackSeconds?: number | null) {
  if (Number.isFinite(playerDuration) && playerDuration > 0) return playerDuration;
  const fallback = Number(fallbackSeconds) || 0;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

type OttPremiumPlayerProps = {
  video: OttVideo;
  nextVideo?: OttVideo | null;
};

export function OttPremiumPlayer({ video, nextVideo }: OttPremiumPlayerProps) {
  const [, setLocation] = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [speed, setSpeed] = useState(1);
  const [xpFlash, setXpFlash] = useState(false);
  const [xpAmount, setXpAmount] = useState(20);
  const [saved, setSaved] = useState(() => getWatchProgress(video.id));
  const resumedVideoRef = useRef<string | null>(null);
  const audience = useMemo(() => ottAudienceFromRole(), []);
  const progress = useOttWatchProgress({
    audience,
    contentId: video.id,
    title: video.title,
    subjectId: video.subjectId,
    playbackMode: "stream",
  });

  const cardItem = {
    ...video,
    _id: video.id,
    fileUrl: video.videoUrl,
  };
  const { isYouTube, url: playbackUrl } = getEduOTTPlaybackUrl(cardItem);
  useModuleUsageIframePlayback(Boolean(isYouTube && playbackUrl));

  useEffect(() => {
    fetchServerProgressMap().then((map) => {
      const row = map[video.id];
      if (row) setSaved(row);
    });
  }, [video.id]);

  const persistLocal = useCallback(
    (position: number, duration: number, completed?: boolean) => {
      const entry = {
        videoId: video.id,
        positionSeconds: position,
        durationSeconds: duration,
        updatedAt: new Date().toISOString(),
        completed,
      };
      saveWatchProgress(entry);
      setSaved(entry);
    },
    [video.id],
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el || isYouTube) return;
    if (resumedVideoRef.current !== video.id && saved?.videoId === video.id && saved.positionSeconds > 5) {
      resumedVideoRef.current = video.id;
      el.currentTime = saved.positionSeconds;
    }
    const onTimeUpdate = () => {
      const dur = saneDuration(el.duration, video.durationSeconds);
      if (dur > 0) {
        const pct = (el.currentTime / dur) * 100;
        persistLocal(el.currentTime, dur, pct >= 92);
        progress.recordTimeUpdate(el.currentTime, dur);
        if (pct >= 80 && !xpFlash) {
          setXpFlash(true);
          setXpAmount(20);
        }
      } else {
        progress.recordTimeUpdate(el.currentTime || 0, 0);
      }
    };
    el.addEventListener("timeupdate", onTimeUpdate);
    return () => el.removeEventListener("timeupdate", onTimeUpdate);
  }, [isYouTube, persistLocal, progress, saved, video.id, video.durationSeconds, xpFlash]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  const completionPct = saved
    ? Math.min(100, Math.round((saved.positionSeconds / (saved.durationSeconds || 1)) * 100))
    : 0;

  const chapterLabel = [video.chapter, video.module].filter(Boolean).join(" · ");

  return (
    <div className="viswam-ott">
      <OttTopBar showBack backHref="/edu-ott" onSearch={() => setLocation("/edu-ott/search")} />
      <div className="viswam-ott-main ott-player-layout">
        <div>
          <div className="ott-player-frame">
            {!playbackUrl ? (
              <p className="flex h-full items-center justify-center text-sm text-slate-400">
                Video unavailable
              </p>
            ) : isYouTube ? (
              <iframe
                title={video.title}
                src={`https://www.youtube.com/embed/${extractYouTubeId(playbackUrl)}?rel=0&start=${saved?.positionSeconds ? Math.floor(saved.positionSeconds) : 0}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : (
              <SecureStreamVideo
                ref={videoRef}
                src={playbackUrl}
                playsInline
                autoPlay
                className="h-full w-full"
                wrapperClassName="h-full w-full"
                onPlay={progress.onPlay}
                onPause={(event) => {
                  const el = event.currentTarget;
                  const dur = saneDuration(el.duration, video.durationSeconds);
                  persistLocal(el.currentTime, dur, saved?.completed);
                  progress.forceFlush(el.currentTime, dur);
                }}
                onEnded={() => {
                  const duration = saneDuration(
                    videoRef.current?.duration || 0,
                    video.durationSeconds,
                  );
                  const pos = duration || videoRef.current?.currentTime || 0;
                  persistLocal(pos, duration || pos, true);
                  progress.forceFlush(pos, duration || pos);
                  if (nextVideo) setLocation(`/edu-ott/watch/${nextVideo.id}`);
                }}
              />
            )}
          </div>

          <div className="ott-player-controls">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                className={`ott-control-chip ${speed === s ? "active" : ""}`}
                onClick={() => setSpeed(s)}
                disabled={isYouTube}
              >
                {s}x
              </button>
            ))}
            {!isYouTube && playbackUrl ? (
              <span className="ott-control-chip inline-flex items-center gap-1 opacity-80 cursor-default">
                <Lock className="h-3 w-3" />
                Stream only
              </span>
            ) : null}
            <button
              type="button"
              className="ott-control-chip"
              onClick={() => videoRef.current?.requestFullscreen?.()}
            >
              <Maximize className="mr-1 inline h-3 w-3" />
              Fullscreen
            </button>
          </div>

          {xpFlash ? (
            <p className="ott-xp-pop mt-3 flex items-center gap-2 text-sm font-bold text-emerald-400">
              <Zap className="h-4 w-4" /> +{xpAmount} XP — lesson complete!
            </p>
          ) : null}

          <h1 className="mt-4 text-xl font-bold text-white">{video.title}</h1>
          {chapterLabel ? <p className="mt-1 text-sm text-slate-400">{chapterLabel}</p> : null}
          {completionPct > 0 ? (
            <p className="mt-2 text-xs text-emerald-400/90">Progress {completionPct}%</p>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-300">
            {video.hasQuiz ? (
              <span className="inline-flex items-center gap-1.5">
                <FileQuestion className="h-4 w-4" /> Quiz
              </span>
            ) : null}
            {video.hasNotes ? (
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="h-4 w-4" /> Notes
              </span>
            ) : null}
            {video.hasAttachments ? (
              <span className="inline-flex items-center gap-1.5">
                <Paperclip className="h-4 w-4" /> Files
              </span>
            ) : null}
            {video.hasDiscussion ? (
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="h-4 w-4" /> Discussion
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <OttBottomNav />
    </div>
  );
}
