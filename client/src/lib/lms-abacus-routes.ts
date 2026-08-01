/** Abacus practice routes embedded in Viswam LMS (not standalone `/abacus/*` portal). */
export const LMS_ABACUS_ROUTES = {
  admin: {
    hub: '/admin/abacus',
    about: '/admin/abacus/about',
    videos: '/admin/abacus/videos',
  },
  teacher: {
    hub: '/teacher/abacus',
    students: '/teacher/abacus/students',
    reports: '/teacher/abacus/reports',
    about: '/teacher/abacus/about',
    practice: '/teacher/abacus/practice',
    practiceResults: '/teacher/abacus/practice/results',
    practiceDigital: '/teacher/abacus/practice/digital',
    practicePhysical: '/teacher/abacus/practice/physical',
    teacherTool: '/teacher/abacus/practice/teacher-tool',
    videos: '/teacher/abacus/videos',
  },
  student: {
    hub: '/student/abacus',
    about: '/student/abacus/about',
    practice: '/student/abacus/practice',
    practiceResults: '/student/abacus/practice/results',
    practiceDigital: '/student/abacus/practice/digital',
    practicePhysical: '/student/abacus/practice/physical',
    practiceAssessment: '/student/abacus/practice/assessment',
    videos: '/student/abacus/videos',
  },
} as const;

/** @deprecated Use nested practice routes */
export const LMS_ABACUS_LEGACY_ROUTES = {
  teacher: {
    practice: '/teacher/abacus/practice/digital',
    physicalPractice: '/teacher/abacus/practice/physical',
    teacherTool: '/teacher/abacus/practice/teacher-tool',
  },
  student: {
    practice: '/student/abacus/practice/digital',
    physicalPractice: '/student/abacus/practice/physical',
    assessment: '/student/abacus/practice/assessment',
  },
} as const;

export function isLmsAbacusPath(pathname: string): boolean {
  return (
    pathname.startsWith('/admin/abacus') ||
    pathname.startsWith('/teacher/abacus') ||
    pathname.startsWith('/student/abacus')
  );
}
