import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { OttRestrictionsPayload, OttDeliveryMode } from "@/lib/ott-restrictions";

const MODES: { value: OttDeliveryMode; label: string; hint: string }[] = [
  { value: "download", label: "Download only", hint: "Offline in-app downloads; no streaming" },
  { value: "stream", label: "Streaming only", hint: "Watch online; no downloads" },
  { value: "hybrid", label: "Hybrid", hint: "Download and stream; view limits apply to streams" },
];

const VIEW_LIMITS: { value: string; label: string }[] = [
  { value: "1", label: "1" },
  { value: "2", label: "2 (default)" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5" },
  { value: "unlimited", label: "Unlimited" },
];

type Props = {
  restrictions: OttRestrictionsPayload;
  onChange: (next: OttRestrictionsPayload) => void;
};

export function OttDeliverySettings({ restrictions, onChange }: Props) {
  const mode = restrictions.mode || "download";
  const maxViews =
    restrictions.maxVideoViews === null || restrictions.maxVideoViews === undefined
      ? "unlimited"
      : String(restrictions.maxVideoViews);

  const patch = (partial: Partial<OttRestrictionsPayload>) => {
    onChange({ ...restrictions, ...partial });
  };

  const setMode = (next: OttDeliveryMode) => {
    patch({
      mode: next,
      downloadsEnabled: next === "download" || next === "hybrid",
      streamingEnabled: next === "stream" || next === "hybrid",
      features: {
        ...restrictions.features,
        downloads: next === "download" || next === "hybrid",
      },
      delivery: {
        ...restrictions.delivery,
        mobileDownloads: next === "download" || next === "hybrid",
        webStreaming: next === "stream" || next === "hybrid",
      },
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div>
        <h3 className="text-sm font-bold text-slate-900">OTT delivery mode</h3>
        <p className="text-xs text-slate-500 mt-1">
          Choose how this school accesses Viswam OTT — download, stream, or both.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => setMode(m.value)}
            className={`rounded-xl border p-3 text-left transition ${
              mode === m.value
                ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-400"
                : "border-slate-200 hover:border-emerald-200"
            }`}
          >
            <span className="text-sm font-semibold text-slate-900">{m.label}</span>
            <p className="text-[11px] text-slate-500 mt-1 leading-snug">{m.hint}</p>
          </button>
        ))}
      </div>

      {(mode === "stream" || mode === "hybrid") && (
        <div className="space-y-2">
          <Label>Streaming view limit (per video, per user)</Label>
          <Select value={maxViews} onValueChange={(v) => patch({ maxVideoViews: v === "unlimited" ? null : Number(v) })}>
            <SelectTrigger className="max-w-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEW_LIMITS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-slate-500">
            Count increments when playback starts. Blocked message: view limit reached — contact administrator.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-4 pt-1">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 min-w-[200px]">
          <span className="text-sm text-slate-700">Downloads enabled</span>
          <Switch
            checked={restrictions.downloadsEnabled !== false && mode !== "stream"}
            disabled={mode === "stream"}
            onCheckedChange={(c) =>
              patch({
                downloadsEnabled: c,
                features: { ...restrictions.features, downloads: c },
                delivery: { ...restrictions.delivery, mobileDownloads: c },
              })
            }
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 min-w-[200px]">
          <span className="text-sm text-slate-700">Streaming enabled</span>
          <Switch
            checked={restrictions.streamingEnabled !== false && mode !== "download"}
            disabled={mode === "download"}
            onCheckedChange={(c) =>
              patch({
                streamingEnabled: c,
                delivery: { ...restrictions.delivery, webStreaming: c },
              })
            }
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3 py-2 min-w-[280px]">
          <div>
            <span className="text-sm text-slate-700">Screen protection</span>
            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
              Blocks screenshots, screen recording, and casting in mobile OTT
            </p>
          </div>
          <Switch
            checked={restrictions.features?.screenProtection !== false}
            onCheckedChange={(c) =>
              patch({
                features: { ...restrictions.features, screenProtection: c },
                screenProtectionEnabled: c,
              })
            }
          />
        </div>
      </div>
    </div>
  );
}
