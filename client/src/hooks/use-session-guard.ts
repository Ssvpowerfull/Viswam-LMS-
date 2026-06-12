import { useEffect } from "react";
import { API_BASE_URL } from "@/lib/api-config";
import { handleSessionSuperseded } from "@/lib/session-auth";

/** Polls auth so superseded super-admin / teacher sessions sign out on stale devices. */
export function useSessionGuard(enabled = true, intervalMs = 45_000) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let cancelled = false;

    const check = async () => {
      const token = localStorage.getItem("authToken");
      if (!token || cancelled) return;
      try {
        const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (res.status === 401) {
          const body = await res.json().catch(() => ({}));
          handleSessionSuperseded(res.status, body);
        }
      } catch {
        /* network blip */
      }
    };

    void check();
    const id = window.setInterval(() => void check(), intervalMs);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled, intervalMs]);
}
