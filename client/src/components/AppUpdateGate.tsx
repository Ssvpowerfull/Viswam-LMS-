import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  fetchReleaseCheck,
  getInstalledAppVersion,
  getReleasePlatform,
  type ReleaseCheck,
} from "@/lib/app-release";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { CloudDownload } from "lucide-react";

const DISMISS_KEY = "app_update_dismissed_version";

function ForceUpdateOverlay({ check }: { check: ReleaseCheck }) {
  const openUpdate = useCallback(() => {
    if (check.updateUrl) {
      window.open(check.updateUrl, "_blank", "noopener,noreferrer");
    }
  }, [check.updateUrl]);

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/80 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50">
          <CloudDownload className="h-8 w-8 text-emerald-600" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">Update required</h2>
        <p className="mt-3 text-sm text-slate-600">
          {check.message ||
            "This version is no longer supported. Please install the latest update to continue."}
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Your version: {check.currentVersion} · Required: {check.latestVersion}
        </p>
        <Button className="mt-6 w-full rounded-xl" onClick={openUpdate} disabled={!check.updateUrl}>
          Update now
        </Button>
      </div>
    </div>
  );
}

/** Desktop (and mobile web) release gate — checks VPS policy on launch. */
export function AppUpdateGate({ children }: { children: React.ReactNode }) {
  const [check, setCheck] = useState<ReleaseCheck | null>(null);
  const [showSoft, setShowSoft] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    if (!isDesktopApp()) return;

    void (async () => {
      const res = await fetchReleaseCheck(getReleasePlatform(), getInstalledAppVersion());
      if (!res.ok || !res.data) return;
      setCheck(res.data);
      if (res.data.updateRecommended) {
        const dismissed = localStorage.getItem(DISMISS_KEY) === res.data.latestVersion;
        setShowSoft(!dismissed);
      }
    })();
  }, []);

  const openUpdate = () => {
    if (!check?.updateUrl) return;
    window.open(check.updateUrl, "_blank", "noopener,noreferrer");
  };

  const dismissSoft = () => {
    if (!check) return;
    localStorage.setItem(DISMISS_KEY, check.latestVersion);
    setShowSoft(false);
  };

  return (
    <>
      {check?.updateRequired ? <ForceUpdateOverlay check={check} /> : null}
      {showSoft && check && !check.updateRequired ? (
        <div className="fixed top-0 left-0 right-0 z-[9999] flex items-center gap-3 bg-slate-900 px-4 py-3 text-white shadow-lg">
          <div className="flex-1 text-sm">
            <span className="font-semibold">Update available</span>
            <span className="text-white/75"> · v{check.latestVersion}</span>
          </div>
          <Button size="sm" className="rounded-lg bg-emerald-600 hover:bg-emerald-700" onClick={openUpdate}>
            Update
          </Button>
          <button type="button" className="text-white/70 text-sm" onClick={dismissSoft}>
            Later
          </button>
        </div>
      ) : null}
      {check?.updateRequired ? null : children}
    </>
  );
}
