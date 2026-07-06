import { isAbacusProductRef } from '@/lib/abacus-product';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { adminProgramsTabUrl, teacherProgramsTabUrl } from '@/lib/desktop/paths-navigation';

export function studentProgramsTabUrl(productCode?: string): string {
  const base = '/learning-paths';
  const code = String(productCode || '').trim();
  return code ? `${base}?product=${encodeURIComponent(code)}` : base;
}

export function lmsAbacusHubPath(role: 'student' | 'teacher'): string {
  return role === 'teacher' ? LMS_ABACUS_ROUTES.teacher.hub : LMS_ABACUS_ROUTES.student.hub;
}

export function lmsAbacusProductPath(
  role: 'student' | 'teacher' | 'admin',
  productCode: string,
): string {
  if (role === 'teacher') return teacherProgramsTabUrl(productCode);
  if (role === 'admin') return adminProgramsTabUrl(productCode);
  return studentProgramsTabUrl(productCode);
}

/** Open licensed program — Abacus goes to the program hub for teachers & students. */
export function openLicensedProgram(
  role: 'student' | 'teacher' | 'admin',
  productCode: string | undefined,
  setLocation: (path: string) => void,
): void {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (isAbacusProductRef(code)) {
    if (role === 'teacher') {
      setLocation(LMS_ABACUS_ROUTES.teacher.hub);
      return;
    }
    if (role === 'student') {
      setLocation(LMS_ABACUS_ROUTES.student.hub);
      return;
    }
    setLocation(adminProgramsTabUrl(code));
    return;
  }

  setLocation(lmsAbacusProductPath(role, code));
}
