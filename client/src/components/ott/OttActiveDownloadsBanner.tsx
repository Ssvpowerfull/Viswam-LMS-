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
};

/** Summary banner for multiple simultaneous OTT downloads. */
export function OttActiveDownloadsBanner({ items, onCancel }: Props) {
  if (!items.length) return null;

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 space-y-3">
      <p className="text-sm font-semibold text-emerald-900">
        Downloading {items.length} video{items.length === 1 ? "" : "s"}…
      </p>
      {items.map((item) => (
        <div key={item.id} className="space-y-1.5">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-emerald-950 truncate">{item.title}</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-bold text-emerald-700">{item.percent}%</span>
              {onCancel ? (
                <button
                  type="button"
                  className="rounded-full p-1 text-red-600 hover:bg-red-50"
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
