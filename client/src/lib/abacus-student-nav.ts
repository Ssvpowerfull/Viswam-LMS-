import {
  LayoutDashboard,
  BarChart3,
  BookOpen,
  Calculator,
  Hand,
  ClipboardCheck,
  User,
} from 'lucide-react';
import type { PremiumNavItem } from '@/components/layout/PremiumDashboardShell';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { DIGITAL_PRACTICE_LABEL, PHYSICAL_PRACTICE_LABEL, ASSIGNMENT_LABEL } from '@/lib/abacus-practice-labels';

export const ABACUS_STUDENT_PRIMARY_NAV: PremiumNavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, href: ABACUS_ROUTES.studentDashboard },
  {
    id: 'results',
    label: 'My Results',
    icon: BarChart3,
    href: `${ABACUS_ROUTES.studentDashboard}?tab=results`,
  },
  { id: 'profile', label: 'Profile', icon: User, href: ABACUS_ROUTES.profile },
  { id: 'about', label: 'About', icon: BookOpen, href: ABACUS_ROUTES.about },
];

export const ABACUS_STUDENT_MODE_NAV: PremiumNavItem[] = [
  { id: 'digital', label: DIGITAL_PRACTICE_LABEL, icon: Calculator, href: ABACUS_ROUTES.practice },
  { id: 'physical', label: PHYSICAL_PRACTICE_LABEL, icon: Hand, href: ABACUS_ROUTES.physicalPractice },
  { id: 'assessment', label: ASSIGNMENT_LABEL, icon: ClipboardCheck, href: ABACUS_ROUTES.assessment },
];

/** Full desktop nav (primary + practice modes). */
export const ABACUS_STUDENT_NAV: PremiumNavItem[] = [
  ...ABACUS_STUDENT_PRIMARY_NAV,
  ...ABACUS_STUDENT_MODE_NAV,
];

export function abacusStudentNavActiveId(pathname: string, search = ''): string {
  if (pathname === ABACUS_ROUTES.about) {
    return 'about';
  }
  if (pathname === ABACUS_ROUTES.profile) {
    return 'profile';
  }
  if (pathname === ABACUS_ROUTES.practice || pathname === ABACUS_ROUTES.practiceResults) {
    return 'digital';
  }
  if (pathname === ABACUS_ROUTES.physicalPractice) {
    return 'physical';
  }
  if (pathname === ABACUS_ROUTES.assessment || pathname === ABACUS_ROUTES.assessmentResults) {
    return 'assessment';
  }
  if (pathname === ABACUS_ROUTES.resultsHistory) {
    return 'results';
  }
  if (pathname === ABACUS_ROUTES.studentDashboard) {
    const tab = new URLSearchParams(search.startsWith('?') ? search : `?${search}`).get('tab');
    return tab === 'results' ? 'results' : 'overview';
  }
  return 'overview';
}

export function abacusStudentDashboardTab(pathname: string, search = ''): 'overview' | 'results' {
  return abacusStudentNavActiveId(pathname, search) === 'results' ? 'results' : 'overview';
}
