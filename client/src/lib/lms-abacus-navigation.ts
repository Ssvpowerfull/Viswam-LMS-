import { isAbacusProductRef } from '@/lib/abacus-product';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { adminProgramsTabUrl, teacherProgramsTabUrl } from '@/lib/desktop/paths-navigation';

export function studentProgramsTabUrl(productCode?: string): string {
  const base = '/learning-paths';
  const code = String(productCode || '').trim();
  return code ? `${base}?product=${encodeURIComponent(code)}` : base;
}

export function lmsAbacusHubPath(role: 'student' | 'teacher' | 'admin'): string {
  if (role === 'admin') return LMS_ABACUS_ROUTES.admin.hub;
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

/** Open licensed program — Abacus goes to the program hub (all LMS roles). */
export function openLicensedProgram(
  role: 'student' | 'teacher' | 'admin',
  productCode: string | undefined,
  setLocation: (path: string) => void,
): void {
  const code = String(productCode || '').trim();
  if (!code) return;

  if (isAbacusProductRef(code)) {
    setLocation(lmsAbacusHubPath(role));
    return;
  }

  setLocation(lmsAbacusProductPath(role, code));
}
