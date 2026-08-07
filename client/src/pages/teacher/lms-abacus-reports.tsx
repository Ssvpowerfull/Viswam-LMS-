import { useSearch } from 'wouter';
import { AbacusTeacherStudentsRoster } from '@/components/abacus/AbacusTeacherStudentsRoster';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { isFromAccountSearch } from '@/lib/account-navigation';

/** Teacher-facing student practice/assessment report list. */
export default function TeacherLmsAbacusReportsPage() {
  usePageTitle('Student reports');
  const fromAccount = isFromAccountSearch(useSearch());
  const { profile } = useAbacusPortal({ role: 'teacher', strict: true });
  const students = profile?.students ?? [];
  const isSchoolLogin = profile?.user.isSchoolLogin === true;

  return (
    <LmsAbacusModuleLayout
      title="Student reports"
      wide
      fullBleed
      requiredRole="teacher"
      showModeSubNav={false}
      backHref={fromAccount ? '/teacher/dashboard?tab=account' : undefined}
      backLabel={fromAccount ? 'Back to Account' : undefined}
    >
      <p className="mb-4 text-sm text-slate-600">
        Tap the report icon on a student to open practice and assessment scores.
      </p>
      <AbacusTeacherStudentsRoster
        students={students}
        isSchoolLogin={isSchoolLogin}
        showReportIcon
        defaultExpandFirstWithResults
        emptyHint="Ask school admin to assign students to you (Teachers → Students)."
      />
    </LmsAbacusModuleLayout>
  );
}
