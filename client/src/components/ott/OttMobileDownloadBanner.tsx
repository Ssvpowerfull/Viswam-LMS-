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
      <div className="flex gap-3 rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-left">
        <Monitor className="h-5 w-5 shrink-0 text-sky-800 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-sky-900">Streaming enabled</p>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Watch lessons online with <strong>Watch now</strong>. Downloads are disabled for your school.
          </p>
        </div>
      </div>
    );
  }

  if (showStream && showDownload) {
    return (
      <div className="flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-left">
        <Smartphone className="h-5 w-5 shrink-0 text-emerald-800 mt-0.5" />
        <div>
          <p className="text-sm font-semibold text-emerald-900">Hybrid delivery</p>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            <strong>Watch now</strong> streams online. <strong>Save &amp; watch</strong> stores videos inside the
            mobile or desktop app only — not as browser file downloads.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 rounded-xl border border-[#E0D9CE] bg-[#F5EDDA]/60 px-4 py-3 text-left">
      <Smartphone className="h-5 w-5 shrink-0 text-[#1A3557] mt-0.5" />
      <div>
        <p className="text-sm font-semibold text-[#1A3557]">In-app download only</p>
        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
          Videos save and play inside the {PRODUCT_NAME} mobile or desktop app only — like Netflix downloads.
          No files saved outside the app on the website.
        </p>
      </div>
    </div>
  );
}
