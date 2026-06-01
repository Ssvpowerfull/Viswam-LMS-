export type SuperAdminModuleGroup = 'core' | 'content' | 'insights' | 'system';

export type SuperAdminModule = {
  id: string;
  label: string;
  description: string;
  group: SuperAdminModuleGroup;
  icon: string;
  /** expo-router path under /super-admin */
  route: string;
  /** Opens full web client (Vercel) — same UI as browser */
  useWebClient?: boolean;
};

export const SUPER_ADMIN_MODULE_GROUPS: { key: SuperAdminModuleGroup; label: string }[] = [
  { key: 'core', label: 'Overview' },
  { key: 'content', label: 'Content' },
  { key: 'insights', label: 'Insights' },
  { key: 'system', label: 'System' },
];

/** Mirrors web `SUPER_ADMIN_NAV_ITEMS` (+ OTT school access on mobile). */
export const SUPER_ADMIN_MODULES: SuperAdminModule[] = [
  {
    id: 'dashboard',
    label: 'Command center',
    description: 'Platform overview and quick stats',
    group: 'core',
    icon: 'grid-outline',
    route: '/super-admin/web/dashboard',
    useWebClient: true,
  },
  {
    id: 'products',
    label: 'Products',
    description: 'Learning products schools subscribe to',
    group: 'core',
    icon: 'layers-outline',
    route: '/super-admin/web/products',
    useWebClient: true,
  },
  {
    id: 'admins',
    label: 'School management',
    description: 'Schools, admins, and access',
    group: 'core',
    icon: 'business-outline',
    route: '/super-admin/web/admins',
    useWebClient: true,
  },
  {
    id: 'abacus',
    label: 'Abacus',
    description: 'Abacus schools, teachers, students, and catalog',
    group: 'core',
    icon: 'calculator-outline',
    route: '/super-admin/web/abacus',
    useWebClient: true,
  },
  {
    id: 'subjects-and-content',
    label: 'Content studio',
    description: 'Curriculum, classes, uploads, learning paths',
    group: 'content',
    icon: 'library-outline',
    route: '/super-admin/web/subjects-and-content',
    useWebClient: true,
  },
  {
    id: 'viswam-ott-studio',
    label: 'Viswam OTT studio',
    description: 'Upload and manage streaming catalog',
    group: 'content',
    icon: 'play-circle-outline',
    route: '/super-admin/web/viswam-ott-studio',
    useWebClient: true,
  },
  {
    id: 'viswam-ott-access',
    label: 'OTT school access',
    description: 'Hide classes & videos per school',
    group: 'content',
    icon: 'shield-outline',
    route: '/super-admin/web/viswam-ott-access',
    useWebClient: true,
  },
  {
    id: 'periods',
    label: 'Learning periods',
    description: 'Product-wide period timetable',
    group: 'content',
    icon: 'time-outline',
    route: '/super-admin/web/periods',
    useWebClient: true,
  },
  {
    id: 'calendar',
    label: 'School calendar',
    description: 'Events and academic milestones',
    group: 'content',
    icon: 'calendar-outline',
    route: '/super-admin/web/calendar',
    useWebClient: true,
  },
  {
    id: 'analytics',
    label: 'Analytics',
    description: 'Usage and performance insights',
    group: 'insights',
    icon: 'stats-chart-outline',
    route: '/super-admin/web/analytics',
    useWebClient: true,
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    description: 'Plans and billing overview',
    group: 'insights',
    icon: 'card-outline',
    route: '/super-admin/web/subscriptions',
    useWebClient: true,
  },
  {
    id: 'settings',
    label: 'System settings',
    description: 'Platform configuration',
    group: 'system',
    icon: 'settings-outline',
    route: '/super-admin/web/settings',
    useWebClient: true,
  },
];

export function superAdminWebModuleIdFromRoute(route: string): string | null {
  const m = route.match(/\/super-admin\/web\/([^/]+)/);
  return m?.[1] ?? null;
}

export function modulesByGroup(group: SuperAdminModuleGroup): SuperAdminModule[] {
  return SUPER_ADMIN_MODULES.filter((m) => m.group === group);
}
