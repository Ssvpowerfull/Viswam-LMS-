/**
 * Canonical LMS module registry (server-authoritative).
 *
 * Add a new trackable module HERE and mirror it in
 * `client/src/lib/module-registry.ts` — `scripts/verify-module-usage.mjs`
 * fails if the two id lists drift apart.
 *
 * `routes` are matched as "exact path or path prefix": an entry `/student/abacus`
 * matches `/student/abacus` and `/student/abacus/practice/digital`, so every
 * student / teacher / admin variant of a product resolves to one stable id.
 * Longest matching route wins, so overlapping prefixes stay deterministic.
 */
export const LMS_MODULES = [
  {
    id: 'abacus',
    name: 'Abacus',
    routes: ['/abacus', '/student/abacus', '/teacher/abacus', '/admin/abacus'],
  },
  {
    id: 'vishwam-edu',
    name: 'Vishwam EDU',
    routes: ['/vishwam-edu-content', '/asli-prep-content', '/vishwam-edu'],
  },
  {
    id: 'edu-ott',
    name: 'Vishwam OTT',
    routes: ['/edu-ott'],
  },
  {
    id: 'daily-dose',
    name: 'Daily Dose',
    routes: ['/daily-dose', '/student/daily-dose', '/teacher/daily-dose', '/admin/daily-dose'],
  },
  {
    id: 'omr',
    name: 'OMR',
    routes: [
      '/omr',
      '/teacher/omr',
      '/teacher/omr-results',
      '/teacher/omr-leaderboard',
      '/admin/omr-results',
      '/admin/omr-leaderboard',
      '/student/omr-results',
      '/student/omr-leaderboard',
    ],
  },
  {
    id: 'exams',
    name: 'Exams',
    routes: ['/exams', '/student-exams'],
  },
  {
    id: 'learning-paths',
    name: 'Learning Paths',
    routes: ['/learning-paths'],
  },
  {
    id: 'timetable',
    name: 'Timetable',
    routes: ['/timetable', '/admin/timetable', '/teacher/timetable'],
  },
  {
    id: 'periods',
    name: 'Periods',
    routes: ['/periods', '/student/periods', '/admin/period', '/teacher/period'],
  },
  {
    id: 'subjects',
    name: 'Subjects',
    routes: ['/subjects', '/subject', '/admin/subject', '/teacher/subject'],
  },
  {
    id: 'practice-tests',
    name: 'Practice Tests',
    routes: ['/tests', '/quiz'],
  },
];

const MODULE_BY_ID = new Map(LMS_MODULES.map((m) => [m.id, m]));

/** Route prefix → module, longest prefix first so nested routes stay stable. */
const ROUTE_RULES = LMS_MODULES.flatMap((m) => m.routes.map((route) => ({ route, module: m })))
  .sort((a, b) => b.route.length - a.route.length);

export const LMS_MODULE_IDS = LMS_MODULES.map((m) => m.id);

function normalizePath(pathname) {
  const raw = String(pathname || '').trim();
  if (!raw) return '';
  const withoutOrigin = raw.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  const path = withoutOrigin.split('?')[0].split('#')[0];
  const prefixed = path.startsWith('/') ? path : `/${path}`;
  return prefixed.length > 1 ? prefixed.replace(/\/+$/, '') : prefixed;
}

/** Resolve a router location to a registered module, or null for untracked routes. */
export function resolveModuleForPath(pathname) {
  const path = normalizePath(pathname);
  if (!path) return null;
  for (const rule of ROUTE_RULES) {
    if (path === rule.route || path.startsWith(`${rule.route}/`)) return rule.module;
  }
  return null;
}

export function isTrackableModuleId(moduleId) {
  return MODULE_BY_ID.has(String(moduleId || '').trim());
}

export function getModule(moduleId) {
  return MODULE_BY_ID.get(String(moduleId || '').trim()) || null;
}

/** Display snapshot stored on each session/aggregate row. */
export function getModuleName(moduleId) {
  return getModule(moduleId)?.name || String(moduleId || '');
}
