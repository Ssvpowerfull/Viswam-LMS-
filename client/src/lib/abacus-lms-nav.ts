import { Calculator, ClipboardCheck, Hand, Wrench } from 'lucide-react';
import type { PremiumNavItem } from '@/components/layout/PremiumDashboardShell';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import {
  ASSIGNMENT_LABEL,
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/lib/abacus-practice-labels';

export const ABACUS_TEACHER_LMS_MODE_NAV: PremiumNavItem[] = [
  { id: 'tool', label: TEACHER_TOOL_LABEL, icon: Wrench, href: LMS_ABACUS_ROUTES.teacher.teacherTool },
  { id: 'digital', label: DIGITAL_PRACTICE_LABEL, icon: Calculator, href: LMS_ABACUS_ROUTES.teacher.practice },
  {
    id: 'physical',
    label: PHYSICAL_PRACTICE_LABEL,
    icon: Hand,
    href: LMS_ABACUS_ROUTES.teacher.physicalPractice,
  },
];

export const ABACUS_STUDENT_LMS_MODE_NAV: PremiumNavItem[] = [
  { id: 'digital', label: DIGITAL_PRACTICE_LABEL, icon: Calculator, href: LMS_ABACUS_ROUTES.student.practice },
  {
    id: 'physical',
    label: PHYSICAL_PRACTICE_LABEL,
    icon: Hand,
    href: LMS_ABACUS_ROUTES.student.physicalPractice,
  },
  { id: 'assessment', label: ASSIGNMENT_LABEL, icon: ClipboardCheck, href: LMS_ABACUS_ROUTES.student.assessment },
];

export function abacusTeacherLmsNavActiveId(pathname: string): string {
  if (pathname === LMS_ABACUS_ROUTES.teacher.hub) return 'hub';
  if (pathname === LMS_ABACUS_ROUTES.teacher.about) return 'about';
  if (pathname === LMS_ABACUS_ROUTES.teacher.teacherTool) return 'tool';
  if (pathname === LMS_ABACUS_ROUTES.teacher.physicalPractice) return 'physical';
  if (pathname === LMS_ABACUS_ROUTES.teacher.practice) return 'digital';
  return 'digital';
}

export function abacusStudentLmsNavActiveId(pathname: string): string {
  if (pathname === LMS_ABACUS_ROUTES.student.hub) return 'hub';
  if (pathname === LMS_ABACUS_ROUTES.student.about) return 'about';
  if (pathname === LMS_ABACUS_ROUTES.student.assessment) return 'assessment';
  if (pathname === LMS_ABACUS_ROUTES.student.physicalPractice) return 'physical';
  if (pathname === LMS_ABACUS_ROUTES.student.practice) return 'digital';
  return 'digital';
}
