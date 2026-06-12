import { Smartphone } from "lucide-react";
import { PRODUCT_NAME } from "@/lib/brand";

/** Shown on web — OTT is mobile download-only (no streaming). */
export function OttMobileOnlyGate() {
  return (
    <div className="ott-mobile-only-gate flex min-h-[60vh] flex-col items-center justify-center px-6 py-16 text-center bg-[#F8F6F1]">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F5EDDA]">
        <Smartphone className="h-8 w-8 text-[#1A3557]" />
      </div>
      <h1 className="text-2xl font-bold text-[#1A3557]">Viswam OTT is in-app only</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600">
        OTT streaming and offline downloads are available in the {PRODUCT_NAME} Android app and Windows
        desktop app (.exe) — not in the browser.
      </p>
      <p className="mt-6 text-xs text-slate-500">
        Sign in with the same account and open the OTT tab in the mobile or desktop app.
      </p>
    </div>
  );
}
