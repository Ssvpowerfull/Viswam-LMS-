import { useEffect } from "react";
import { isDesktopApp } from "@/lib/is-desktop-app";

let protectionConsumers = 0;

async function setNativeContentProtection(enabled: boolean): Promise<void> {
  const api = typeof window !== "undefined" ? window.viswamDesktop?.setContentProtection : undefined;
  if (typeof api !== "function") return;
  try {
    await api(enabled);
  } catch {
    /* older EXE builds lack this bridge */
  }
}

/**
 * Electron content protection bridge.
 *
 * School "Screen protection" is **mobile-only** (screenshots / Cast / Smart View).
 * EXE players must not blank the window from that toggle. This hook always clears
 * protection so any older sticky state is removed, and never turns it on.
 */
export function useDesktopScreenProtection(_enabled: boolean) {
  useEffect(() => {
    if (!isDesktopApp()) return;
    protectionConsumers = 0;
    void setNativeContentProtection(false);
  }, []);
}
