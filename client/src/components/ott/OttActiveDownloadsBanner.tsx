import { Progress } from "@/components/ui/progress";

type ActiveDownload = {
  id: string;
  title: string;
  percent: number;
};

type Props = {
  items: ActiveDownload[];
};

/** Summary banner for multiple simultaneous OTT downloads. */
export function OttActiveDownloadsBanner({ items }: Props) {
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
            <span className="font-bold text-emerald-700 shrink-0">{item.percent}%</span>
          </div>
          <Progress value={item.percent} className="h-2" />
        </div>
      ))}
    </div>
  );
}
