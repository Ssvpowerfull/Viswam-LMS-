/**
 * Maps mobile module ids → web client paths (parity with `client/src/App.tsx`).
 */
import { WEB_APP_URL } from './api';

export const WEB_APP_DEFAULT = WEB_APP_URL;

export type SuperAdminWebModule = {
  id: string;
  webPath: string;
  /** `sessionStorage.superAdminRestoreView` for SPA section */
  restoreView?: string;
};

export const SUPER_ADMIN_WEB_MODULES: Record<string, SuperAdminWebModule> = {
  dashboard: { id: 'dashboard', webPath: '/super-admin/dashboard', restoreView: 'dashboard' },
  products: { id: 'products', webPath: '/super-admin/dashboard', restoreView: 'products' },
  admins: { id: 'admins', webPath: '/super-admin/dashboard', restoreView: 'admins' },
  'subjects-and-content': {
    id: 'subjects-and-content',
    webPath: '/super-admin/dashboard',
    restoreView: 'subjects-and-content',
  },
  'ai-content-studio': {
    id: 'ai-content-studio',
    webPath: '/super-admin/dashboard',
    restoreView: 'ai-content-studio',
  },
  'viswam-ott-studio': {
    id: 'viswam-ott-studio',
    webPath: '/super-admin/dashboard',
    restoreView: 'viswam-ott',
  },
  'viswam-ott-access': {
    id: 'viswam-ott-access',
    webPath: '/super-admin/dashboard',
    restoreView: 'viswam-ott-access',
  },
  periods: { id: 'periods', webPath: '/super-admin/dashboard', restoreView: 'periods' },
  exams: { id: 'exams', webPath: '/super-admin/dashboard', restoreView: 'exams' },
  calendar: { id: 'calendar', webPath: '/super-admin/dashboard', restoreView: 'calendar' },
  analytics: { id: 'analytics', webPath: '/super-admin/dashboard', restoreView: 'analytics' },
  'student-analytics': {
    id: 'student-analytics',
    webPath: '/super-admin/dashboard',
    restoreView: 'student-analytics',
  },
  subscriptions: {
    id: 'subscriptions',
    webPath: '/super-admin/dashboard',
    restoreView: 'subscriptions',
  },
  settings: { id: 'settings', webPath: '/super-admin/dashboard', restoreView: 'settings' },
  'home-banners': { id: 'home-banners', webPath: '/super-admin/dashboard', restoreView: 'home-banners' },
};

export function resolveSuperAdminWebModule(viewKey: string): SuperAdminWebModule {
  return SUPER_ADMIN_WEB_MODULES[viewKey] ?? SUPER_ADMIN_WEB_MODULES.dashboard;
}

export const STUDENT_WEB_ROUTES = {
  home: '/dashboard',
  learn: '/learning-paths',
  ott: '/edu-ott',
  profile: '/profile',
  exams: '/student-exams',
  tests: '/tests',
  vishwamEdu: '/vishwam-edu-content',
} as const;

export const ADMIN_WEB_ROUTES = {
  home: '/admin/dashboard',
  periods: '/admin/dashboard',
  ott: '/admin/dashboard',
  profile: '/profile',
} as const;

export const TEACHER_WEB_ROUTES = {
  home: '/teacher/dashboard',
  timetable: '/teacher/timetable',
} as const;
