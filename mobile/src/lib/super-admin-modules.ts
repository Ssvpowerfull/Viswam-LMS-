export type SuperAdminModuleGroup = 'core' | 'content' | 'insights' | 'system';

export type SuperAdminModule = {
  id: string;
  label: string;
  description: string;
  group: SuperAdminModuleGroup;
  icon: string;
  /** expo-router path under /super-admin */
  route: string;
};

export const SUPER_ADMIN_MODULE_GROUPS: { key: SuperAdminModuleGroup; label: string }[] = [
  { key: 'core', label: 'Overview' },
  { key: 'content', label: 'Content' },
  { key: 'insights', label: 'Insights' },
  { key: 'system', label: 'System' },
];

/** Native super-admin modules (classical mobile UI). */
export const SUPER_ADMIN_MODULES: SuperAdminModule[] = [
  {
    id: 'dashboard',
    label: 'Command center',
    description: 'Platform overview and quick stats',
    group: 'core',
    icon: 'grid-outline',
    route: '/super-admin/(tabs)',
  },
  {
    id: 'products',
    label: 'Products',
    description: 'Learning products schools subscribe to',
    group: 'core',
    icon: 'layers-outline',
    route: '/super-admin/products',
  },
  {
    id: 'program-covers',
    label: 'Program covers',
    description: 'Change My Programs artwork for every product',
    group: 'content',
    icon: 'images-outline',
    route: '/super-admin/program-covers',
  },
  {
    id: 'admins',
    label: 'School management',
    description: 'Schools, admins, and access',
    group: 'core',
    icon: 'business-outline',
    route: '/super-admin/schools',
  },
  {
    id: 'subjects-and-content',
    label: 'Content studio',
    description: 'Curriculum, classes, uploads, learning paths',
    group: 'content',
    icon: 'library-outline',
    route: '/super-admin/content',
  },
  {
    id: 'ai-content-studio',
    label: 'AI Content Studio',
    description: 'Upload textbooks and generate book-grounded AI content',
    group: 'content',
    icon: 'sparkles-outline',
    route: '/super-admin/ai-content-studio',
  },
  {
    id: 'viswam-ott-studio',
    label: 'Viswam OTT studio',
    description: 'Upload and manage streaming catalog',
    group: 'content',
    icon: 'play-circle-outline',
    route: '/super-admin/ott-studio',
  },
  {
    id: 'viswam-ott-access',
    label: 'OTT school access',
    description: 'Hide classes & videos per school',
    group: 'content',
    icon: 'shield-outline',
    route: '/super-admin/ott-access',
  },
  {
    id: 'periods',
    label: 'Learning periods',
    description: 'Product-wide period timetable',
    group: 'content',
    icon: 'time-outline',
    route: '/super-admin/periods',
  },
  {
    id: 'exams',
    label: 'Exam management',
    description: 'Create exams, upload questions, assign schools',
    group: 'content',
    icon: 'clipboard-outline',
    route: '/super-admin/exams',
  },
  {
    id: 'calendar',
    label: 'School calendar',
    description: 'Events and academic milestones',
    group: 'content',
    icon: 'calendar-outline',
    route: '/super-admin/calendar',
  },
  {
    id: 'daily-dose',
    label: 'Daily Dose',
    description: 'Word a Day and Question of the Day',
    group: 'content',
    icon: 'sunny-outline',
    route: '/super-admin/daily-dose',
  },
  {
    id: 'home-banners',
    label: 'Home banners',
    description: 'Carousel slides on admin and teacher home screens',
    group: 'content',
    icon: 'images-outline',
    route: '/super-admin/banners',
  },
  {
    id: 'analytics',
    label: 'Analytics',
    description: 'Usage and performance insights',
    group: 'insights',
    icon: 'stats-chart-outline',
    route: '/super-admin/analytics',
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    description: 'Plans and billing overview',
    group: 'insights',
    icon: 'card-outline',
    route: '/super-admin/subscriptions',
  },
  {
    id: 'operators',
    label: 'Super admin team',
    description: 'Create operators and assign module access',
    group: 'system',
    icon: 'people-outline',
    route: '/super-admin/operators',
  },
  {
    id: 'settings',
    label: 'App updates',
    description: 'Force-update policy for mobile & desktop',
    group: 'system',
    icon: 'settings-outline',
    route: '/super-admin/settings',
  },
];

export function superAdminModuleIdFromRoute(route: string): string | null {
  const mod = SUPER_ADMIN_MODULES.find((m) => m.route === route);
  if (mod) return mod.id;
  const legacy = route.match(/\/super-admin\/web\/([^/]+)/);
  return legacy?.[1] ?? null;
}

/** @deprecated Use superAdminModuleIdFromRoute */
export function superAdminWebModuleIdFromRoute(route: string): string | null {
  return superAdminModuleIdFromRoute(route);
}

export function modulesByGroup(group: SuperAdminModuleGroup): SuperAdminModule[] {
  return SUPER_ADMIN_MODULES.filter((m) => m.group === group);
}
