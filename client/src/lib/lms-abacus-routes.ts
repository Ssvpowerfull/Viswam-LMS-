/** Abacus practice routes embedded in Viswam LMS (not standalone `/abacus/*` portal). */
export const LMS_ABACUS_ROUTES = {
  teacher: {
    hub: '/teacher/abacus',
    practice: '/teacher/abacus/practice',
    physicalPractice: '/teacher/abacus/physical-practice',
    teacherTool: '/teacher/abacus/teacher-tool',
    about: '/teacher/abacus/about',
  },
  student: {
    hub: '/student/abacus',
    practice: '/student/abacus/practice',
    physicalPractice: '/student/abacus/physical-practice',
    assessment: '/student/abacus/assessment',
    about: '/student/abacus/about',
  },
} as const;

export function isLmsAbacusPath(pathname: string): boolean {
  return pathname.startsWith('/teacher/abacus') || pathname.startsWith('/student/abacus');
}
