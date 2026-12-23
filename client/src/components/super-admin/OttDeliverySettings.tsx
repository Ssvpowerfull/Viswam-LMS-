import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SaChipRow, SaSectionTitle } from "@/components/desktop/superadmin/ui";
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
  /** Desktop EXE uses chip rows + theme tokens for visibility. */
  variant?: "web" | "desktop";
};

export function OttDeliverySettings({ restrictions, onChange, variant = "web" }: Props) {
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

  const toggleRow = (
    label: string,
    checked: boolean,
    onCheckedChange: (c: boolean) => void,
    opts?: { hint?: string; disabled?: boolean },
  ) => (
    <div
      className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
      style={{
        borderColor: variant === "desktop" ? "var(--m-border)" : undefined,
        background: variant === "desktop" ? "var(--m-surface)" : undefined,
      }}
    >
      <div className="min-w-0 flex-1">
        <span
          className="text-sm font-medium"
          style={variant === "desktop" ? { color: "var(--m-text)" } : undefined}
        >
          {label}
        </span>
        {opts?.hint ? (
          <p
            className="text-[11px] mt-0.5 leading-snug"
            style={variant === "desktop" ? { color: "var(--m-text-muted)" } : { color: "#64748b" }}
          >
            {opts.hint}
          </p>
        ) : null}
      </div>
      <Switch checked={checked} disabled={opts?.disabled} onCheckedChange={onCheckedChange} />
    </div>
  );

  if (variant === "desktop") {
    return (
      <div className="space-y-4">
        <SaSectionTitle>OTT delivery mode</SaSectionTitle>
        <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          Choose how this school accesses Viswam OTT — download, stream, or both (same as mobile APK).
        </p>
        <SaChipRow
          items={MODES.map((m) => ({ id: m.value, label: m.label }))}
          selected={mode}
          onSelect={(id) => setMode(id as OttDeliveryMode)}
        />
        <p className="text-[11px] leading-snug" style={{ color: "var(--m-text-muted)" }}>
          {MODES.find((m) => m.value === mode)?.hint}
        </p>

        {(mode === "stream" || mode === "hybrid") && (
          <>
            <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
              Streaming view limit (per video, per user)
            </div>
            <SaChipRow
              items={VIEW_LIMITS.map((o) => ({ id: o.value, label: o.label }))}
              selected={maxViews}
              onSelect={(v) => patch({ maxVideoViews: v === "unlimited" ? null : Number(v) })}
            />
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              Count increments when playback starts.
            </p>
          </>
        )}

        {toggleRow(
          "Downloads enabled",
          restrictions.downloadsEnabled !== false && mode !== "stream",
          (c) =>
            patch({
              downloadsEnabled: c,
              features: { ...restrictions.features, downloads: c },
              delivery: { ...restrictions.delivery, mobileDownloads: c },
            }),
          { disabled: mode === "stream" },
        )}
        {toggleRow(
          "Streaming enabled",
          restrictions.streamingEnabled !== false && mode !== "download",
          (c) =>
            patch({
              streamingEnabled: c,
              delivery: { ...restrictions.delivery, webStreaming: c },
            }),
          { disabled: mode === "download" },
        )}
        {toggleRow(
          "Screen protection",
          restrictions.features?.screenProtection !== false,
          (c) =>
            patch({
              features: { ...restrictions.features, screenProtection: c },
              screenProtectionEnabled: c,
            }),
          { hint: "Mobile only. ON: blocks screenshots/recording on phone. Does not affect EXE." },
        )}
        {toggleRow(
          "Allow casting",
          restrictions.features?.allowCasting === true,
          (c) =>
            patch({
              features: { ...restrictions.features, allowCasting: c },
              allowCastingEnabled: c,
            }),
          { hint: "Lets students and teachers cast authorized videos. Independent of screen protection." },
        )}
      </div>
    );
  }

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
          <Select
            value={maxViews}
            onValueChange={(v) => patch({ maxVideoViews: v === "unlimited" ? null : Number(v) })}
          >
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
            Count increments when playback starts. Blocked message: view limit reached — contact
            administrator.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-4 pt-1">
        {toggleRow(
          "Downloads enabled",
          restrictions.downloadsEnabled !== false && mode !== "stream",
          (c) =>
            patch({
              downloadsEnabled: c,
              features: { ...restrictions.features, downloads: c },
              delivery: { ...restrictions.delivery, mobileDownloads: c },
            }),
          { disabled: mode === "stream" },
        )}
        {toggleRow(
          "Streaming enabled",
          restrictions.streamingEnabled !== false && mode !== "download",
          (c) =>
            patch({
              streamingEnabled: c,
              delivery: { ...restrictions.delivery, webStreaming: c },
            }),
          { disabled: mode === "download" },
        )}
        {toggleRow(
          "Screen protection",
          restrictions.features?.screenProtection !== false,
          (c) =>
            patch({
              features: { ...restrictions.features, screenProtection: c },
              screenProtectionEnabled: c,
            }),
          { hint: "Mobile only. ON: blocks screenshots/recording on phone. Does not affect EXE." },
        )}
        {toggleRow(
          "Allow casting",
          restrictions.features?.allowCasting === true,
          (c) =>
            patch({
              features: { ...restrictions.features, allowCasting: c },
              allowCastingEnabled: c,
            }),
          { hint: "Lets students and teachers cast authorized videos. Independent of screen protection." },
        )}
      </div>
    </div>
  );
}
