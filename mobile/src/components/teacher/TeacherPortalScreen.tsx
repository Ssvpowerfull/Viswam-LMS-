import { TeacherDashboardScreen } from '@/src/components/teacher/TeacherDashboardScreen';

/** @deprecated Use TeacherDashboardScreen directly from route files. */
export function TeacherPortalScreen() {
  return <TeacherDashboardScreen tab="home" />;
}
