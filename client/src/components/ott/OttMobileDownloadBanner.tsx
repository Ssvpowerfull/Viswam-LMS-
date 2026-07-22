import { Monitor, Smartphone } from "lucide-react";
import type { OttDeliveryMode } from "@/lib/ott/quota-api";
import { PRODUCT_NAME } from "@/lib/brand";

type Props = {
  mode?: OttDeliveryMode;
  streamingEnabled?: boolean;
};

/** Reminder about how OTT delivery works on web vs in-app. */
export function OttMobileDownloadBanner({ mode = "download", streamingEnabled = false }: Props) {
  const showStream = streamingEnabled && (mode === "stream" || mode === "hybrid");
  const showDownload = mode === "download" || mode === "hybrid";

  if (showStream && !showDownload) {
    return (
      <div className="ott-panel ott-stat--sky flex gap-3 rounded-xl border px-4 py-3 text-left">
        <Monitor className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--ott-stat-sky-value)" }} />
        <div>
          <p className="text-sm font-semibold" style={{ color: "var(--ott-stat-sky-value)" }}>
            Streaming enabled
          </p>
          <p className="ott-panel__muted mt-1 text-xs leading-relaxed">
            Watch lessons online with <strong>Watch now</strong>. Downloads are disabled for your school.
          </p>
        </div>
      </div>
    );
  }

  if (showStream && showDownload) {
    return (
      <div className="ott-panel ott-stat--ok flex gap-3 rounded-xl border px-4 py-3 text-left">
        <Smartphone className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--ott-stat-ok-value)" }} />
        <div>
          <p className="text-sm font-semibold" style={{ color: "var(--ott-stat-ok-value)" }}>
            Hybrid delivery
          </p>
          <p className="ott-panel__muted mt-1 text-xs leading-relaxed">
            <strong>Watch now</strong> streams online. <strong>Save &amp; watch</strong> stores videos inside the
            mobile or desktop app only — not as browser file downloads.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ott-panel flex gap-3 rounded-xl border px-4 py-3 text-left">
      <Smartphone className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--ott-panel-title)" }} />
      <div>
        <p className="ott-panel__title text-sm font-semibold">In-app download only</p>
        <p className="ott-panel__muted mt-1 text-xs leading-relaxed">
          Videos save and play inside the {PRODUCT_NAME} mobile or desktop app only — like Netflix downloads.
          No files saved outside the app on the website.
        </p>
      </div>
    </div>
  );
}
