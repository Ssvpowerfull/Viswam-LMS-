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
  {
    id: 'tool',
    label: TEACHER_TOOL_LABEL,
    icon: Wrench,
    href: LMS_ABACUS_ROUTES.teacher.teacherTool,
  },
  {
    id: 'digital',
    label: DIGITAL_PRACTICE_LABEL,
    icon: Calculator,
    href: LMS_ABACUS_ROUTES.teacher.practiceDigital,
  },
  {
    id: 'physical',
    label: PHYSICAL_PRACTICE_LABEL,
    icon: Hand,
    href: LMS_ABACUS_ROUTES.teacher.practicePhysical,
  },
];

export const ABACUS_STUDENT_LMS_MODE_NAV: PremiumNavItem[] = [
  {
    id: 'digital',
    label: DIGITAL_PRACTICE_LABEL,
    icon: Calculator,
    href: LMS_ABACUS_ROUTES.student.practiceDigital,
  },
  {
    id: 'physical',
    label: PHYSICAL_PRACTICE_LABEL,
    icon: Hand,
    href: LMS_ABACUS_ROUTES.student.practicePhysical,
  },
  {
    id: 'assessment',
    label: ASSIGNMENT_LABEL,
    icon: ClipboardCheck,
    href: LMS_ABACUS_ROUTES.student.practiceAssessment,
  },
];

export function abacusTeacherLmsNavActiveId(pathname: string): string {
  if (pathname === LMS_ABACUS_ROUTES.teacher.hub) return 'hub';
  if (pathname === LMS_ABACUS_ROUTES.teacher.about) return 'about';
  if (pathname === LMS_ABACUS_ROUTES.teacher.videos) return 'videos';
  if (pathname === LMS_ABACUS_ROUTES.teacher.practice) return 'practice';
  if (pathname === LMS_ABACUS_ROUTES.teacher.teacherTool) return 'tool';
  if (pathname === LMS_ABACUS_ROUTES.teacher.practicePhysical) return 'physical';
  if (pathname === LMS_ABACUS_ROUTES.teacher.practiceDigital) return 'digital';
  return 'digital';
}

export function abacusStudentLmsNavActiveId(pathname: string): string {
  if (pathname === LMS_ABACUS_ROUTES.student.hub) return 'hub';
  if (pathname === LMS_ABACUS_ROUTES.student.about) return 'about';
  if (pathname === LMS_ABACUS_ROUTES.student.videos) return 'videos';
  if (pathname === LMS_ABACUS_ROUTES.student.practice) return 'practice';
  if (pathname === LMS_ABACUS_ROUTES.student.practiceAssessment) return 'assessment';
  if (pathname === LMS_ABACUS_ROUTES.student.practicePhysical) return 'physical';
  if (pathname === LMS_ABACUS_ROUTES.student.practiceDigital) return 'digital';
  return 'digital';
}
