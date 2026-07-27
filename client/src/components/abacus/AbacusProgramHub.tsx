import { ArrowLeft, BookOpen, Calculator, ClipboardList, PlayCircle, Users } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { AbacusActionCard } from '@/components/abacus/AbacusActionCard';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { abacusPageBg } from '@/lib/abacus-theme';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { studentProgramsTabUrl } from '@/lib/lms-abacus-navigation';
import { teacherProgramsTabUrl } from '@/lib/desktop/paths-navigation';
import {
  isLmsAbacusEmbed,
  showStudentLmsAbacusFeatures,
  showTeacherLmsAbacusFeatures,
} from '@/lib/product-access';
import { getUser } from '@/lib/auth-utils';
import { Redirect } from 'wouter';

type Role = 'student' | 'teacher';

type Props = {
  role: Role;
};

export function AbacusProgramHub({ role }: Props) {
  usePageTitle('Abacus');
  const [, setLocation] = useLocation();
  const user = getUser();
  const allowed =
    role === 'teacher' ? showTeacherLmsAbacusFeatures(user) : showStudentLmsAbacusFeatures(user);
  const { loading, profile, error } = useAbacusPortal({ role, strict: true });

  if (!allowed || !isLmsAbacusEmbed(user)) {
    return <Redirect href={role === 'teacher' ? '/teacher/dashboard' : '/dashboard'} />;
  }

  if (loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error}
      </div>
    );
  }

  const routes = role === 'teacher' ? LMS_ABACUS_ROUTES.teacher : LMS_ABACUS_ROUTES.student;
  const programsBackHref =
    role === 'teacher' ? teacherProgramsTabUrl() : studentProgramsTabUrl();
  const studentCount = profile?.stats?.students ?? profile?.students?.length ?? 0;

  return (
    <div className="abacus-page-shell min-h-screen pb-28" style={{ backgroundColor: abacusPageBg() }}>
      <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6 sm:py-6">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mb-3 -ml-2"
          onClick={() => setLocation(programsBackHref)}
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to My Programs
        </Button>
        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">My Programs</p>
          <h1 className="text-2xl font-extrabold text-slate-900">Abacus</h1>
          {profile?.school?.name ? (
            <p className="mt-1 text-sm text-slate-600">{profile.school.name}</p>
          ) : null}
          <p className="mt-2 text-sm text-slate-600">
            Learn about the soroban, practice daily, and watch lesson videos.
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-1">
          {role === 'teacher' ? (
            <>
              <AbacusActionCard
                title="Student reports"
                description={
                  studentCount > 0
                    ? `${studentCount} assigned — open scores and practice history`
                    : 'View practice and assessment reports for your students'
                }
                icon={ClipboardList}
                href={LMS_ABACUS_ROUTES.teacher.reports}
                accent="gold"
              />
              <AbacusActionCard
                title="My students"
                description={
                  studentCount > 0
                    ? `${studentCount} assigned — levels and student details`
                    : 'View students assigned to you'
                }
                icon={Users}
                href={LMS_ABACUS_ROUTES.teacher.students}
                accent="navy"
              />
            </>
          ) : null}
          <AbacusActionCard
            title="About Abacus"
            description="Study guide for parts, finger technique, and soroban basics."
            icon={BookOpen}
            href={routes.about}
            accent="gold"
          />
          <AbacusActionCard
            title="Practice"
            description="Digital practice, physical abacus drills, and assessments."
            icon={Calculator}
            href={routes.practice}
            accent="emerald"
          />
          <AbacusActionCard
            title="Video Classes"
            description="Lesson videos and learning materials for your level."
            icon={PlayCircle}
            href={routes.videos}
            accent="navy"
          />
        </div>
      </div>
    </div>
  );
}
