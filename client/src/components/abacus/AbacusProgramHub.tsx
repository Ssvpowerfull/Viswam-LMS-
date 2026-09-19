import { ArrowLeft, BookOpen, Calculator, PlayCircle } from 'lucide-react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { AbacusActionCard } from '@/components/abacus/AbacusActionCard';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { abacusPageBg } from '@/lib/abacus-theme';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { studentProgramsTabUrl } from '@/lib/lms-abacus-navigation';
import { adminProgramsTabUrl, teacherProgramsTabUrl } from '@/lib/desktop/paths-navigation';
import {
  isLmsAbacusEmbed,
  getAvailableProducts,
  showStudentLmsAbacusFeatures,
  showTeacherLmsAbacusFeatures,
} from '@/lib/product-access';
import { getUser } from '@/lib/auth-utils';
import { Redirect } from 'wouter';

type Role = 'student' | 'teacher' | 'admin';

type Props = {
  role: Role;
};

export function AbacusProgramHub({ role }: Props) {
  usePageTitle('Abacus');
  const [, setLocation] = useLocation();
  const user = getUser();
  const isAdmin = role === 'admin';
  const allowed = isAdmin
    ? user?.role === 'admin' && getAvailableProducts(user).abacus
    : role === 'teacher'
      ? showTeacherLmsAbacusFeatures(user)
      : showStudentLmsAbacusFeatures(user);
  const { loading, profile, error } = useAbacusPortal({
    role: role === 'admin' ? 'teacher' : role,
    strict: !isAdmin,
  });

  if (!allowed || (!isAdmin && !isLmsAbacusEmbed(user))) {
    return (
      <Redirect
        href={
          role === 'admin'
            ? '/admin/dashboard'
            : role === 'teacher'
              ? '/teacher/dashboard'
              : '/dashboard'
        }
      />
    );
  }

  if (!isAdmin && loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (!isAdmin && error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error}
      </div>
    );
  }

  const routes =
    role === 'admin'
      ? LMS_ABACUS_ROUTES.admin
      : role === 'teacher'
        ? LMS_ABACUS_ROUTES.teacher
        : LMS_ABACUS_ROUTES.student;
  const programsBackHref =
    role === 'admin'
      ? adminProgramsTabUrl()
      : role === 'teacher'
        ? teacherProgramsTabUrl()
        : studentProgramsTabUrl();

  return (
    <div
      className="abacus-page-shell abacus-page-shell--viewport min-h-[100dvh] pb-28"
      style={{ backgroundColor: abacusPageBg() }}
    >
      <div className="w-full max-w-none px-4 py-4 sm:px-6 sm:py-6">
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
          {!isAdmin && profile?.school?.name ? (
            <p className="mt-1 text-sm text-slate-600">{profile.school.name}</p>
          ) : null}
          <p className="mt-2 text-sm text-slate-600">
            {isAdmin
              ? 'Learn about the soroban and browse Abacus lesson videos for your school.'
              : 'Learn about the soroban, browse lesson videos, and explore Abacus materials.'}
          </p>
        </header>

        <div className="grid gap-3 sm:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
          <AbacusActionCard
            title="About Abacus"
            description="Study guide for parts, finger technique, and soroban basics."
            icon={BookOpen}
            href={routes.about}
            accent="gold"
          />
          {!isAdmin ? (
            <AbacusActionCard
              title="Practice"
              description="Digital practice, physical abacus drills, and assessments."
              icon={Calculator}
              href={'practice' in routes ? routes.practice : LMS_ABACUS_ROUTES.teacher.practice}
              accent="emerald"
            />
          ) : null}
          <AbacusActionCard
            title="Video Classes"
            description="Lesson videos and learning materials for your school."
            icon={PlayCircle}
            href={routes.videos}
            accent="navy"
          />
        </div>
      </div>
    </div>
  );
}
