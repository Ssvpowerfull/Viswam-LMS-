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
    id: 'abacus-digital',
    name: 'Abacus Digital Practice',
    routes: [
      '/abacus/practice',
      '/abacus/student/practice',
      '/abacus/teacher/practice',
      '/abacus/student/assessment',
      '/abacus/teacher/assessment',
      '/student/abacus/practice/digital',
      '/teacher/abacus/practice/digital',
      '/student/abacus/practice/assessment',
      '/teacher/abacus/practice/assessment',
    ],
  },
  {
    id: 'abacus-physical',
    name: 'Abacus Physical Practice',
    routes: [
      '/abacus/physical-practice',
      '/abacus/student/physical',
      '/abacus/teacher/physical',
      '/student/abacus/practice/physical',
      '/teacher/abacus/practice/physical',
    ],
  },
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
    routes: [
      '/edu-ott',
      '/student/ott',
      '/teacher/ott',
      '/admin/ott',
      '/student/watch',
      '/tv/ott',
      '/teacher/downloads',
      '/admin/downloads',
    ],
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
      '/admin/omr',
      '/student/omr',
    ],
  },
  {
    id: 'exams',
    name: 'Exams',
    routes: ['/exams', '/student-exams', '/student/exams'],
  },
  {
    id: 'learning-paths',
    name: 'Learning Paths',
    routes: [
      '/learning-paths',
      '/student/learn',
      '/teacher/learning-paths',
      '/admin/learning-paths',
      '/teacher/paths',
      '/admin/paths',
      '/teacher/content',
    ],
  },
  {
    id: 'timetable',
    name: 'Timetable',
    routes: ['/timetable', '/admin/timetable', '/teacher/timetable'],
  },
  {
    id: 'periods',
    name: 'Periods',
    routes: [
      '/periods',
      '/student/periods',
      '/admin/period',
      '/teacher/period',
      '/admin/periods',
      '/teacher/periods',
    ],
  },
  {
    id: 'subjects',
    name: 'Subjects',
    routes: [
      '/subjects',
      '/subject',
      '/admin/subject',
      '/teacher/subject',
      '/student/subject',
    ],
  },
  {
    id: 'practice-tests',
    name: 'Practice Tests',
    routes: ['/tests', '/quiz'],
  },
];

/** Legacy hub + digital + physical — selecting "Abacus" in Usage Report includes all three. */
export const ABACUS_MODULE_FAMILY = ['abacus', 'abacus-digital', 'abacus-physical'];

/**
 * Expand a module filter so Abacus Usage Report includes historical `abacus`
 * rows plus the newer digital/physical practice modules.
 * @returns {string[]|null} null = no module filter
 */
export function expandModuleIdFilter(moduleId) {
  const id = String(moduleId || '').trim();
  if (!id || id === 'all') return null;
  if (id === 'abacus' || id === 'abacus-all') return [...ABACUS_MODULE_FAMILY];
  return [id];
}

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

/**
 * Desktop teacher/admin keep My Programs, OTT, periods, and timetable on
 * `/dashboard?tab=…` instead of a dedicated module path.
 */
function moduleIdForDashboardTab(path, search) {
  const tab = String(new URLSearchParams(search).get('tab') || '').trim();
  if (path === '/teacher/dashboard') {
    if (tab === 'content' || tab === 'learning-paths') return 'learning-paths';
    if (tab === 'ott' || tab === 'eduott') return 'edu-ott';
    if (tab === 'periods') return 'periods';
    return null;
  }
  if (path === '/admin/dashboard') {
    if (tab === 'learning-paths' || tab === 'content') return 'learning-paths';
    if (tab === 'eduott' || tab === 'ott') return 'edu-ott';
    if (tab === 'periods') return 'periods';
    if (tab === 'timetable') return 'timetable';
    return null;
  }
  return null;
}

/** Resolve a router location to a registered module, or null for untracked routes. */
export function resolveModuleForPath(pathname) {
  const raw = String(pathname || '').trim();
  const withoutOrigin = raw.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, '');
  const [pathPart, queryPart = ''] = withoutOrigin.split('?');
  const path = normalizePath(pathPart.split('#')[0]);
  if (!path) return null;

  const fromTab = moduleIdForDashboardTab(path, queryPart.split('#')[0]);
  if (fromTab) return getModule(fromTab);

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
