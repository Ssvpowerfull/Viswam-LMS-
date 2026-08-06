import {
  LayoutDashboard,
  BookOpen,
  Calculator,
  Hand,
  Wrench,
  UserCog,
  User,
} from 'lucide-react';
import type { PremiumNavItem } from '@/components/layout/PremiumDashboardShell';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import {
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/lib/abacus-practice-labels';

function searchParams(search = ''): URLSearchParams {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
}

export const ABACUS_TEACHER_PRIMARY_NAV: PremiumNavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, href: ABACUS_ROUTES.teacherDashboard },
  { id: 'tool', label: TEACHER_TOOL_LABEL, icon: Wrench, href: ABACUS_ROUTES.teacherTool },
  { id: 'profile', label: 'Profile', icon: User, href: ABACUS_ROUTES.profile },
  { id: 'about', label: 'About', icon: BookOpen, href: ABACUS_ROUTES.about },
];

export const ABACUS_TEACHER_MODE_NAV: PremiumNavItem[] = [
  { id: 'digital', label: DIGITAL_PRACTICE_LABEL, icon: Calculator, href: ABACUS_ROUTES.practice },
  { id: 'physical', label: PHYSICAL_PRACTICE_LABEL, icon: Hand, href: ABACUS_ROUTES.physicalPractice },
];

/** Mode sub-nav with Teacher Tool first (mobile / LMS parity). */
export const ABACUS_TEACHER_MODE_NAV_WITH_TOOL: PremiumNavItem[] = [
  { id: 'tool', label: TEACHER_TOOL_LABEL, icon: Wrench, href: ABACUS_ROUTES.teacherTool },
  ...ABACUS_TEACHER_MODE_NAV,
];

export const ABACUS_TEACHER_NAV: PremiumNavItem[] = [
  ...ABACUS_TEACHER_PRIMARY_NAV,
  ...ABACUS_TEACHER_MODE_NAV,
];

const ABACUS_SCHOOL_LOGIN_TEACHERS_NAV: PremiumNavItem = {
  id: 'teachers',
  label: 'Teachers',
  icon: UserCog,
  href: `${ABACUS_ROUTES.teacherDashboard}?tab=teachers`,
};

export function abacusTeacherNavItems(isSchoolLogin = false): PremiumNavItem[] {
  if (!isSchoolLogin) return ABACUS_TEACHER_PRIMARY_NAV;
  const items = [...ABACUS_TEACHER_PRIMARY_NAV];
  const overviewIdx = items.findIndex((item) => item.id === 'overview');
  items.splice(overviewIdx + 1, 0, ABACUS_SCHOOL_LOGIN_TEACHERS_NAV);
  return items;
}

export function abacusTeacherModeNavItems(isSchoolLogin = false): PremiumNavItem[] {
  return ABACUS_TEACHER_MODE_NAV_WITH_TOOL;
}

export function abacusTeacherNavActiveId(pathname: string, search = ''): string {
  const params = searchParams(search);
  const fromAccount = params.get('from') === 'account';

  if (pathname === ABACUS_ROUTES.about) return 'about';
  if (pathname === ABACUS_ROUTES.profile) return 'profile';
  if (pathname === ABACUS_ROUTES.teacherTool) return 'tool';
  // Practice reports opened from Account stay under Profile/Account.
  if (
    fromAccount &&
    (pathname === ABACUS_ROUTES.resultsHistory || pathname === ABACUS_ROUTES.practiceResults)
  ) {
    return 'profile';
  }
  if (pathname === ABACUS_ROUTES.practice || pathname === ABACUS_ROUTES.practiceResults) {
    return 'digital';
  }
  if (pathname === ABACUS_ROUTES.physicalPractice) return 'physical';
  if (pathname === ABACUS_ROUTES.teacherDashboard) {
    const tab = params.get('tab');
    if (tab === 'teachers') return 'teachers';
    if (tab === 'students') return fromAccount ? 'profile' : 'students';
    return 'overview';
  }
  return 'overview';
}

export type AbacusTeacherDashboardTab = 'overview' | 'students' | 'teachers';

export function abacusTeacherDashboardTab(pathname: string, search = ''): AbacusTeacherDashboardTab {
  const params = searchParams(search);
  if (pathname !== ABACUS_ROUTES.teacherDashboard) return 'overview';
  const tab = params.get('tab');
  if (tab === 'students') return 'students';
  if (tab === 'teachers') return 'teachers';
  return 'overview';
}
