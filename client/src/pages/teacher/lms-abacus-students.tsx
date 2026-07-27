import { Link } from 'wouter';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { AbacusTeacherStudentsRoster } from '@/components/abacus/AbacusTeacherStudentsRoster';
import { Button } from '@/components/ui/button';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { abacusPageBg } from '@/lib/abacus-theme';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import {
  isLmsAbacusEmbed,
  showTeacherLmsAbacusFeatures,
} from '@/lib/product-access';
import { getUser } from '@/lib/auth-utils';
import { Redirect } from 'wouter';

export default function TeacherLmsAbacusStudentsPage() {
  usePageTitle('Abacus students');
  const user = getUser();
  const { loading, profile, error } = useAbacusPortal({ role: 'teacher', strict: true });

  if (!showTeacherLmsAbacusFeatures(user) || !isLmsAbacusEmbed(user)) {
    return <Redirect href="/teacher/dashboard" />;
  }

  if (loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error || 'Could not load students'}
      </div>
    );
  }

  const students = profile.students ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <div className="abacus-page-shell min-h-screen pb-28" style={{ backgroundColor: abacusPageBg() }}>
      <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6 sm:py-6">
        <Button asChild type="button" variant="ghost" size="sm" className="mb-3 -ml-2">
          <Link href={LMS_ABACUS_ROUTES.teacher.hub}>← Back to Abacus</Link>
        </Button>
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Abacus</p>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {isSchoolLogin ? 'School students' : 'My students'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isSchoolLogin
              ? `${students.length} student${students.length === 1 ? '' : 's'} at your school — tap for results`
              : `${students.length} assigned student${students.length === 1 ? '' : 's'} — tap for full practice results`}
          </p>
        </header>

          <AbacusTeacherStudentsRoster
            students={students}
            isSchoolLogin={isSchoolLogin}
            showReportIcon
            emptyHint="Ask school admin to assign students to you (Teachers → Students)."
          />
      </div>
    </div>
  );
}
