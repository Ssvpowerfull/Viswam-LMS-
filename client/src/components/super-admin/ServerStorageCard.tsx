import { useCallback, useEffect, useState } from "react";
import { HardDrive } from "lucide-react";
import { apiFetch } from "@/lib/api-config";
import { cn } from "@/lib/utils";

export type ServerStorageVolume = {
  id: string;
  label: string;
  path: string;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  availableBytes: number;
  usedPercent: number;
};

type ServerStorageSnapshot = {
  updatedAt: string;
  volumes: ServerStorageVolume[];
};

const POLL_MS = 10_000;

/** Binary GB, same unit as the server `df -h` command. */
export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(2)} GB`;
  const mb = bytes / 1024 ** 2;
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function ServerStorageCard({ className }: { className?: string }) {
  const [snapshot, setSnapshot] = useState<ServerStorageSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/super-admin/dashboard/storage", { cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        data?: ServerStorageSnapshot;
        message?: string;
      };
      if (!res.ok || !body.data?.volumes?.length) {
        throw new Error(body.message || "Could not read server storage");
      }
      setSnapshot(body.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read server storage");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  return (
    <section
      className={cn(
        "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_20px_rgba(11,31,58,0.05)]",
        className,
      )}
      aria-live="polite"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/8 text-[var(--brand-navy)]">
            <HardDrive className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Server storage</h2>
            <p className="text-xs text-slate-500">
              Live disk reading. Available is the space a new upload can use.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden />
          {snapshot?.updatedAt ? `Live · ${formatUpdatedAt(snapshot.updatedAt)}` : "Live"}
        </span>
      </div>

      {loading && !snapshot ? (
        <p className="text-sm text-slate-500">Reading server disk…</p>
      ) : null}

      {error && !snapshot ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : null}

      {snapshot ? (
        <div className="space-y-4">
          {snapshot.volumes.map((volume) => {
            const tight = volume.usedPercent >= 90;
            return (
              <div key={volume.id} className="rounded-xl bg-slate-50 p-4">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{volume.label}</h3>
                  <p className="truncate text-xs text-slate-500" title={volume.path}>
                    {volume.path}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <StorageFigure label="Total" value={formatStorageBytes(volume.totalBytes)} hint="Disk size" />
                  <StorageFigure
                    label="Used"
                    value={formatStorageBytes(volume.usedBytes)}
                    hint={`${volume.usedPercent.toFixed(1)}% full`}
                  />
                  <StorageFigure
                    label="Free"
                    value={formatStorageBytes(volume.freeBytes)}
                    hint="Space with no files"
                  />
                  <StorageFigure
                    label="Available"
                    value={formatStorageBytes(volume.availableBytes)}
                    hint="Uploads can use this"
                    emphasize={tight ? "danger" : "ok"}
                  />
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={cn("h-full rounded-full", tight ? "bg-red-500" : "bg-emerald-500")}
                    style={{ width: `${Math.min(100, Math.max(0, volume.usedPercent))}%` }}
                  />
                </div>
              </div>
            );
          })}
          {error ? <p className="text-xs text-red-700">Last refresh failed. Showing the previous reading.</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function StorageFigure({
  label,
  value,
  hint,
  emphasize,
}: {
  label: string;
  value: string;
  hint: string;
  emphasize?: "ok" | "danger";
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className={cn(
          "mt-1 text-lg font-bold tabular-nums",
          emphasize === "danger" ? "text-red-700" : emphasize === "ok" ? "text-emerald-700" : "text-slate-900",
        )}
      >
        {value}
      </p>
      <p className="text-xs text-slate-500">{hint}</p>
    </div>
  );
}
