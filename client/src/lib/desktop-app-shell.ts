import { isDesktopApp } from "@/lib/is-desktop-app";

/** Persisted theme preference for the desktop (.exe) mobile shell. */
export type DesktopAppearance = "light" | "dark" | "system";

const APPEARANCE_KEY = "viswamDesktopAppearance";

function readStoredRole(): string {
  if (typeof localStorage === "undefined") return "";
  const role = String(localStorage.getItem("userRole") || "").trim().toLowerCase();
  if (role) return role;
  try {
    const raw = localStorage.getItem("user") || localStorage.getItem("superAdminUser");
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { role?: string };
    return String(parsed?.role || "").trim().toLowerCase();
  } catch {
    return "";
  }
}

/** Super Admin stays light; teacher / student / admin default to dark. */
export function isSuperAdminDesktopRole(role = readStoredRole()): boolean {
  return (
    role === "superadmin" ||
    role === "super_admin" ||
    role === "super-admin" ||
    Boolean(typeof localStorage !== "undefined" && localStorage.getItem("superAdminToken"))
  );
}

export function getDesktopAppearance(): DesktopAppearance {
  if (isSuperAdminDesktopRole()) return "light";
  if (typeof localStorage === "undefined") return "dark";
  const raw = localStorage.getItem(APPEARANCE_KEY);
  if (raw === "light" || raw === "dark" || raw === "system") return raw;
  return "dark";
}

export function resolveDesktopDark(pref: DesktopAppearance = getDesktopAppearance()): boolean {
  if (isSuperAdminDesktopRole()) return false;
  if (pref === "dark") return true;
  if (pref === "light") return false;
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Apply the .viswam-desktop-app (+ dark) classes to <html>. Exe only. */
export function applyDesktopAppShellClass(): void {
  if (typeof document === "undefined" || !isDesktopApp()) return;
  const root = document.documentElement;
  root.classList.add("viswam-desktop-app");
  const dark = resolveDesktopDark();
  root.classList.toggle("viswam-desktop-dark", dark);
  if (isSuperAdminDesktopRole() && typeof localStorage !== "undefined") {
    localStorage.setItem(APPEARANCE_KEY, "light");
  }
}

export function setDesktopAppearance(pref: DesktopAppearance): void {
  if (isSuperAdminDesktopRole()) {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(APPEARANCE_KEY, "light");
    }
    if (typeof document !== "undefined" && isDesktopApp()) {
      document.documentElement.classList.remove("viswam-desktop-dark");
    }
    return;
  }
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(APPEARANCE_KEY, pref);
  }
  if (typeof document !== "undefined" && isDesktopApp()) {
    document.documentElement.classList.toggle("viswam-desktop-dark", resolveDesktopDark(pref));
  }
}
