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

function isSuperAdminRoleValue(role: string): boolean {
  return role === "superadmin" || role === "super_admin" || role === "super-admin";
}

/** True on super-admin routes (always light). Login and all other roles stay dark. */
export function isSuperAdminDesktopSurface(): boolean {
  if (typeof window === "undefined") return false;
  const path = (window.location.pathname || "").toLowerCase();
  if (path.startsWith("/super-admin") || path.startsWith("/superadmin")) return true;
  // Logged-in SA on their dashboard shell (path may vary); never treat auth as SA.
  if (
    path === "/" ||
    path === "/login" ||
    path === "/signin" ||
    path.startsWith("/auth/")
  ) {
    return false;
  }
  return isSuperAdminRoleValue(readStoredRole());
}

/** @deprecated prefer isSuperAdminDesktopSurface — kept for account UI checks */
export function isSuperAdminDesktopRole(role = readStoredRole()): boolean {
  return isSuperAdminRoleValue(role) || isSuperAdminDesktopSurface();
}

/**
 * Mandatory dark for every surface except Super Admin.
 * Stored light/system preferences are ignored for non–super-admin.
 */
export function getDesktopAppearance(): DesktopAppearance {
  return isSuperAdminDesktopSurface() ? "light" : "dark";
}

export function resolveDesktopDark(pref: DesktopAppearance = getDesktopAppearance()): boolean {
  if (isSuperAdminDesktopSurface()) return false;
  return true;
}

/** Apply the .viswam-desktop-app (+ dark) classes to <html>. Exe only. */
export function applyDesktopAppShellClass(): void {
  if (typeof document === "undefined" || !isDesktopApp()) return;
  const root = document.documentElement;
  root.classList.add("viswam-desktop-app");
  const dark = resolveDesktopDark();
  root.classList.toggle("viswam-desktop-dark", dark);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(APPEARANCE_KEY, dark ? "dark" : "light");
  }
}

export function setDesktopAppearance(pref: DesktopAppearance): void {
  // Non–super-admin cannot leave dark mode.
  if (!isSuperAdminDesktopSurface()) {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(APPEARANCE_KEY, "dark");
    }
    if (typeof document !== "undefined" && isDesktopApp()) {
      document.documentElement.classList.add("viswam-desktop-dark");
    }
    return;
  }
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(APPEARANCE_KEY, "light");
  }
  if (typeof document !== "undefined" && isDesktopApp()) {
    document.documentElement.classList.remove("viswam-desktop-dark");
  }
  void pref;
}
