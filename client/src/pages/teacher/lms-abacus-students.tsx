import { AbacusTeacherStudentsRoster } from '@/components/abacus/AbacusTeacherStudentsRoster';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';

export default function TeacherLmsAbacusStudentsPage() {
  usePageTitle('Abacus students');
  const { profile } = useAbacusPortal({ role: 'teacher', strict: true });
  const students = profile?.students ?? [];
  const isSchoolLogin = profile?.user.isSchoolLogin === true;

  return (
    <LmsAbacusModuleLayout
      title={isSchoolLogin ? 'School students' : 'My students'}
      wide
      fullBleed
      requiredRole="teacher"
      showModeSubNav={false}
    >
      <p className="mb-4 text-sm text-slate-600">
        {isSchoolLogin
          ? `${students.length} student${students.length === 1 ? '' : 's'} at your school — tap for results`
          : `${students.length} assigned student${students.length === 1 ? '' : 's'} — tap for full practice results`}
      </p>
      <AbacusTeacherStudentsRoster
        students={students}
        isSchoolLogin={isSchoolLogin}
        showReportIcon
        emptyHint="Ask school admin to assign students to you (Teachers → Students)."
      />
    </LmsAbacusModuleLayout>
  );
}
