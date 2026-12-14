import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

function formatCountdown(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

type Props = {
  secondsUntilNext?: number;
  className?: string;
};

export function DailyDoseCountdown({ secondsUntilNext = 0, className }: Props) {
  const [left, setLeft] = useState(secondsUntilNext);

  useEffect(() => {
    setLeft(secondsUntilNext);
  }, [secondsUntilNext]);

  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [left > 0]);

  if (left <= 0) {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${className || ""}`}
        style={{ borderColor: "var(--m-border)", background: "var(--m-stats-strip-bg)", color: "var(--m-text-muted)" }}
      >
        <Clock className="h-3.5 w-3.5" />
        {/* server 0 means nothing is scheduled, not "loading" (HUI-038) */}
        {secondsUntilNext > 0 ? "Next rotation loading…" : "No next rotation scheduled yet"}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${className || ""}`}
      style={{ borderColor: "var(--m-border)", background: "var(--m-stats-strip-bg)", color: "var(--m-text-secondary)" }}
    >
      <Clock className="h-3.5 w-3.5 text-emerald-600" />
      <span>
        Next in <strong className="tabular-nums text-emerald-700">{formatCountdown(left)}</strong>
      </span>
    </div>
  );
}
