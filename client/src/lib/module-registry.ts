/**
 * Canonical LMS module registry (client mirror).
 *
 * Add a new trackable module HERE **and** in `backend/constants/moduleRegistry.js`
 * — `backend/scripts/verify-module-usage.mjs` fails if the two id lists drift.
 * The backend validates every `moduleId` it is sent, so an unknown route can
 * never invent a module.
 *
 * `routes` are matched as "exact path or path prefix": `/student/abacus` matches
 * `/student/abacus` and `/student/abacus/practice/digital`, so every student /
 * teacher / admin variant of a product resolves to one stable id. The longest
 * matching route wins, keeping overlapping prefixes deterministic.
 */
export type LmsModule = {
  id: string;
  name: string;
  routes: string[];
};

export const LMS_MODULES: LmsModule[] = [
  {
    id: "abacus",
    name: "Abacus",
    routes: ["/abacus", "/student/abacus", "/teacher/abacus", "/admin/abacus"],
  },
  {
    id: "vishwam-edu",
    name: "Vishwam EDU",
    routes: ["/vishwam-edu-content", "/asli-prep-content", "/vishwam-edu"],
  },
  {
    id: "edu-ott",
    name: "Vishwam OTT",
    routes: ["/edu-ott"],
  },
  {
    id: "daily-dose",
    name: "Daily Dose",
    routes: ["/daily-dose", "/student/daily-dose", "/teacher/daily-dose", "/admin/daily-dose"],
  },
  {
    id: "omr",
    name: "OMR",
    routes: [
      "/omr",
      "/teacher/omr",
      "/teacher/omr-results",
      "/teacher/omr-leaderboard",
      "/admin/omr-results",
      "/admin/omr-leaderboard",
      "/student/omr-results",
      "/student/omr-leaderboard",
    ],
  },
  {
    id: "exams",
    name: "Exams",
    routes: ["/exams", "/student-exams"],
  },
  {
    id: "learning-paths",
    name: "Learning Paths",
    routes: ["/learning-paths"],
  },
  {
    id: "timetable",
    name: "Timetable",
    routes: ["/timetable", "/admin/timetable", "/teacher/timetable"],
  },
  {
    id: "periods",
    name: "Periods",
    routes: ["/periods", "/student/periods", "/admin/period", "/teacher/period"],
  },
  {
    id: "subjects",
    name: "Subjects",
    routes: ["/subjects", "/subject", "/admin/subject", "/teacher/subject"],
  },
  {
    id: "practice-tests",
    name: "Practice Tests",
    routes: ["/tests", "/quiz"],
  },
];

const MODULE_BY_ID = new Map(LMS_MODULES.map((m) => [m.id, m]));

const ROUTE_RULES = LMS_MODULES.flatMap((m) => m.routes.map((route) => ({ route, module: m }))).sort(
  (a, b) => b.route.length - a.route.length,
);

export const LMS_MODULE_IDS = LMS_MODULES.map((m) => m.id);

function normalizePath(pathname: string): string {
  const raw = String(pathname || "").trim();
  if (!raw) return "";
  const withoutOrigin = raw.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, "");
  const path = withoutOrigin.split("?")[0].split("#")[0];
  const prefixed = path.startsWith("/") ? path : `/${path}`;
  return prefixed.length > 1 ? prefixed.replace(/\/+$/, "") : prefixed;
}

/** Resolve a Wouter location to a registered module, or null for untracked routes. */
export function resolveModuleForPath(pathname: string): LmsModule | null {
  const path = normalizePath(pathname);
  if (!path) return null;
  for (const rule of ROUTE_RULES) {
    if (path === rule.route || path.startsWith(`${rule.route}/`)) return rule.module;
  }
  return null;
}

export function isTrackableModuleId(moduleId: string): boolean {
  return MODULE_BY_ID.has(String(moduleId || "").trim());
}

export function getModule(moduleId: string): LmsModule | null {
  return MODULE_BY_ID.get(String(moduleId || "").trim()) || null;
}

export function getModuleName(moduleId: string): string {
  return getModule(moduleId)?.name || String(moduleId || "");
}

/**
 * Default tracking cadence. The server re-sends the authoritative values on
 * every `/start`, so these are only the values used before the first response.
 */
export const MODULE_USAGE_DEFAULTS = {
  heartbeatSeconds: 30,
  maxCreditSeconds: 45,
  leaseSeconds: 90,
  /**
   * Centralized idle policy — no pointer / keyboard / touch / scroll / focus
   * activity for this long pauses tracking. Mirrors
   * `MODULE_USAGE_IDLE_THRESHOLD_SECONDS` in `backend/constants/moduleUsage.js`.
   */
  idleThresholdSeconds: 120,
};

/** Reporting timezone; the browser's own zone when it is resolvable. */
export const DEFAULT_MODULE_USAGE_TIMEZONE = "Asia/Kolkata";

export function resolveClientTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_MODULE_USAGE_TIMEZONE;
  } catch {
    return DEFAULT_MODULE_USAGE_TIMEZONE;
  }
}
