import { isDesktopApp } from "@/lib/is-desktop-app";

/** Persisted theme preference for the desktop (.exe) mobile shell. */
export type DesktopAppearance = "light" | "dark" | "system";

const APPEARANCE_KEY = "viswamDesktopAppearance";

export function getDesktopAppearance(): DesktopAppearance {
  if (typeof localStorage === "undefined") return "dark";
  const raw = localStorage.getItem(APPEARANCE_KEY);
  if (raw === "light" || raw === "dark" || raw === "system") return raw;
  return "dark";
}

export function resolveDesktopDark(pref: DesktopAppearance = getDesktopAppearance()): boolean {
  if (pref === "dark") return true;
  if (pref === "light") return false;
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Apply the .viswam-desktop-app (+ dark) classes to <html>. Exe only. */
export function applyDesktopAppShellClass(): void {
  if (typeof document === "undefined" || !isDesktopApp()) return;
  const root = document.documentElement;
  root.classList.add("viswam-desktop-app");
  root.classList.toggle("viswam-desktop-dark", resolveDesktopDark());
}

export function setDesktopAppearance(pref: DesktopAppearance): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(APPEARANCE_KEY, pref);
  }
  if (typeof document !== "undefined" && isDesktopApp()) {
    document.documentElement.classList.toggle("viswam-desktop-dark", resolveDesktopDark(pref));
  }
}
