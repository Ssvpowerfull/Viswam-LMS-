import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";

/** Skip buttons only. The video or stream player already shows the timeline. */
export function OttPlaybackControls({
  playing, ready, duration, onToggle, onSkip,
}: {
  playing: boolean;
  ready: boolean;
  position: number;
  duration: number;
  onToggle: () => void;
  onSkip: (seconds: number) => void;
  onSeek: (seconds: number) => void;
}) {
  const canSeek = ready && duration > 0;
  const buttonClass = "inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white";
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3" role="group" aria-label="Video playback controls">
      <button type="button" className={buttonClass} disabled={!ready} onClick={onToggle}
        aria-label={playing ? "Pause video" : "Play video"}>
        {playing ? <Pause className="h-5 w-5" aria-hidden /> : <Play className="h-5 w-5" aria-hidden />}
        {playing ? "Pause" : "Play"}
      </button>
      <button type="button" className={buttonClass} disabled={!canSeek} onClick={() => onSkip(-10)} aria-label="Rewind 10 seconds">
        <RotateCcw className="h-5 w-5" aria-hidden /> 10s
      </button>
      <button type="button" className={buttonClass} disabled={!canSeek} onClick={() => onSkip(10)} aria-label="Forward 10 seconds">
        <RotateCw className="h-5 w-5" aria-hidden /> 10s
      </button>
    </div>
  );
}
