import { ArrowLeft, BookOpen, Calculator, GraduationCap } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { AbacusActionCard } from '@/components/abacus/AbacusActionCard';
import { AbacusQuickAccessTile } from '@/components/abacus/AbacusQuickAccessTile';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  ASSIGNMENT_LABEL,
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/lib/abacus-practice-labels';
import { ABACUS_THEME } from '@/lib/abacus-theme';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { lmsAbacusProductPath, studentProgramsTabUrl } from '@/lib/lms-abacus-navigation';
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
  productCode?: string;
};

export function AbacusProgramHub({ role, productCode = 'ABACUS' }: Props) {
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
      <div className="min-h-screen p-4 sm:p-6" style={{ backgroundColor: ABACUS_THEME.pageBg }}>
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

  const productHref = lmsAbacusProductPath(role, productCode);
  const teacherRoutes = LMS_ABACUS_ROUTES.teacher;
  const studentRoutes = LMS_ABACUS_ROUTES.student;
  const programsBackHref =
    role === 'teacher' ? teacherProgramsTabUrl() : studentProgramsTabUrl();

  return (
    <div className="min-h-screen pb-28" style={{ backgroundColor: ABACUS_THEME.pageBg }}>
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
            About the program, daily practice, and your licensed curriculum.
          </p>
        </header>

        <section className="mb-8">
          <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-slate-800">
            About Abacus
          </h2>
          <AbacusActionCard
            title="About Abacus"
            description="Study guide for parts, finger technique, and soroban basics."
            icon={BookOpen}
            href={role === 'teacher' ? teacherRoutes.about : studentRoutes.about}
            accent="gold"
          />
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-slate-800">
            Abacus practices
          </h2>
          <div className="space-y-2">
            {role === 'teacher' ? (
              <>
                <AbacusQuickAccessTile
                  href={teacherRoutes.teacherTool}
                  title={TEACHER_TOOL_LABEL}
                  subtitle="Interactive soroban & sample problems"
                />
                <AbacusQuickAccessTile
                  href={teacherRoutes.practice}
                  title={DIGITAL_PRACTICE_LABEL}
                  subtitle="Try questions at your level"
                />
                <AbacusQuickAccessTile
                  href={teacherRoutes.physicalPractice}
                  title={PHYSICAL_PRACTICE_LABEL}
                  subtitle="Use your abacus, enter answers"
                />
              </>
            ) : (
              <>
                <AbacusQuickAccessTile
                  href={studentRoutes.practice}
                  title={DIGITAL_PRACTICE_LABEL}
                  subtitle="Practice on screen at your level"
                />
                <AbacusQuickAccessTile
                  href={studentRoutes.physicalPractice}
                  title={PHYSICAL_PRACTICE_LABEL}
                  subtitle="Use your abacus, enter answers"
                />
                <AbacusQuickAccessTile
                  href={studentRoutes.assessment}
                  title={ASSIGNMENT_LABEL}
                  subtitle="Assigned practice & tests"
                />
              </>
            )}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-slate-800">
            Abacus product
          </h2>
          <button
            type="button"
            onClick={() => setLocation(productHref)}
            className="group block w-full text-left"
          >
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white/90 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex h-full flex-col border-b bg-gradient-to-br from-slate-700/10 to-slate-900/5 p-5 text-slate-800">
                <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white/80 shadow-sm ring-1 ring-black/5">
                  <GraduationCap className="h-5 w-5" strokeWidth={2} />
                </span>
                <h3 className="text-base font-semibold text-slate-900">Licensed curriculum</h3>
                <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">
                  Learning paths, lessons, and materials for your school&apos;s Abacus program.
                </p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-slate-800 group-hover:gap-2 transition-all">
                  Open curriculum
                  <Calculator className="h-4 w-4" />
                </span>
              </div>
            </div>
          </button>
        </section>
      </div>
    </div>
  );
}
