import { Progress } from "@/components/ui/progress";
import { X } from "lucide-react";

type ActiveDownload = {
  id: string;
  title: string;
  percent: number;
};

type Props = {
  items: ActiveDownload[];
  onCancel?: (contentId: string) => void;
  variant?: "light" | "dark";
};

/** Summary banner for multiple simultaneous OTT downloads. */
export function OttActiveDownloadsBanner({ items, onCancel, variant = "light" }: Props) {
  if (!items.length) return null;

  const isDark = variant === "dark";

  return (
    <div
      className={
        isDark
          ? "vd-downloads-active rounded-xl border border-[rgba(212,175,90,0.28)] bg-[rgba(212,175,90,0.08)] p-4 space-y-3"
          : "rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 space-y-3"
      }
    >
      <p
        className={
          isDark
            ? "text-sm font-semibold text-[var(--m-accent)]"
            : "text-sm font-semibold text-emerald-900"
        }
      >
        Downloading {items.length} video{items.length === 1 ? "" : "s"}…
      </p>
      {items.map((item) => (
        <div key={item.id} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span
              className={
                isDark
                  ? "font-medium text-[var(--m-text)] truncate"
                  : "font-medium text-emerald-950 truncate"
              }
            >
              {item.title}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={
                  isDark ? "font-bold text-[var(--m-accent)]" : "font-bold text-emerald-700"
                }
              >
                {item.percent}%
              </span>
              {onCancel ? (
                <button
                  type="button"
                  className={
                    isDark
                      ? "rounded-full p-1 text-[var(--m-danger)] hover:bg-[rgba(248,113,113,0.12)]"
                      : "rounded-full p-1 text-red-600 hover:bg-red-50"
                  }
                  aria-label={`Cancel download ${item.title}`}
                  onClick={() => onCancel(item.id)}
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
          <Progress value={item.percent} className="h-2" />
        </div>
      ))}
    </div>
  );
}
