import { Redirect, useLocation, useSearch } from 'wouter';
import { BookOpen, GraduationCap, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AbacusActionCard, AbacusStatCard } from '@/components/abacus/AbacusActionCard';
import { AbacusQuickAccessTile } from '@/components/abacus/AbacusQuickAccessTile';
import { AbacusTeacherChrome } from '@/components/abacus/AbacusTeacherChrome';
import {
  AbacusDashboardSkeleton,
  AbacusWelcomeBanner,
} from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  abacusTeacherDashboardTab,
  abacusTeacherNavActiveId,
} from '@/lib/abacus-teacher-nav';
import { formatAbacusCeilingLabel } from '@/lib/abacus-access';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { PHYSICAL_PRACTICE_LABEL, TEACHER_TOOL_LABEL } from '@/lib/abacus-practice-labels';
import { getUser } from '@/lib/auth-utils';
import { isLmsAbacusEmbed } from '@/lib/product-access';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

export default function AbacusTeacherDashboard() {
  usePageTitle('Abacus Teacher');
  const { loading, profile, error } = useAbacusPortal({ role: 'teacher' });
  const [pathname] = useLocation();
  const search = useSearch();
  const user = getUser();
  if (isLmsAbacusEmbed(user)) {
    return <Redirect href={LMS_ABACUS_ROUTES.teacher.hub} />;
  }
  const activeTab = abacusTeacherDashboardTab(pathname, search);
  const activeNavId = abacusTeacherNavActiveId(pathname, search);

  if (loading) {
    return (
      <div className="min-h-screen p-4 sm:p-6">
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-red-600">
        {error}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen p-4 sm:p-6">
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  const students = profile.students ?? [];
  const teachers = profile.teachers ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;
  const studentCount = profile.stats?.students ?? students.length;
  const teacherCount = profile.stats?.teachers ?? teachers.length;
  const ceiling = formatAbacusCeilingLabel(profile.user.category, profile.user.level);

  return (
    <AbacusTeacherChrome activeId={activeNavId} profile={profile}>
      {activeTab === 'overview' ? (
        <div className="space-y-6">
          <AbacusWelcomeBanner
            profile={profile}
            roleLabel={isSchoolLogin ? 'School Portal' : 'Teacher Portal'}
          />

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {isSchoolLogin ? (
              <AbacusStatCard label="Teachers" value={teacherCount} hint="All staff at this school" />
            ) : null}
            <AbacusStatCard
              label={isSchoolLogin ? 'Students' : 'My Students'}
              value={studentCount}
              hint={isSchoolLogin ? 'Entire school roster' : 'At or below your level'}
            />
            <AbacusStatCard label="Assigned up to" value={ceiling} hint="Maximum category & level" />
            <AbacusStatCard
              label="School"
              value={profile.school?.schoolCode ?? '—'}
              hint={profile.school?.name}
            />
          </div>

          <div>
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wide text-slate-800">
              Quick access
            </h2>
            <div className="space-y-2">
              {isSchoolLogin ? (
                <AbacusQuickAccessTile
                  href={`${ABACUS_ROUTES.teacherDashboard}?tab=teachers`}
                  title="School teachers"
                  subtitle={`${teacherCount} active teachers`}
                />
              ) : null}
              <AbacusQuickAccessTile
                href={`${ABACUS_ROUTES.teacherDashboard}?tab=students`}
                title={isSchoolLogin ? 'School students' : 'My students'}
                subtitle={`${studentCount} students`}
              />
              <AbacusQuickAccessTile
                href={ABACUS_ROUTES.teacherTool}
                title={TEACHER_TOOL_LABEL}
                subtitle="Calculator & sample problems"
              />
              <AbacusQuickAccessTile
                href={ABACUS_ROUTES.practice}
                title="Digital practice"
                subtitle="Try questions at your level"
              />
              <AbacusQuickAccessTile
                href={ABACUS_ROUTES.physicalPractice}
                title={PHYSICAL_PRACTICE_LABEL}
                subtitle="Use your abacus, enter answers"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <AbacusActionCard
              title="About Abacus"
              description="Study guide for parts, finger technique, and soroban basics."
              icon={BookOpen}
              href={ABACUS_ROUTES.about}
              accent="gold"
            />
          </div>

          {isSchoolLogin && teachers.length > 0 ? (
            <Card className="border-slate-200/80 bg-white/90">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Teachers</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {teachers.slice(0, 4).map((teacher) => (
                  <div
                    key={teacher.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{teacher.fullName}</p>
                      <p className="text-xs text-slate-500">{teacher.email}</p>
                    </div>
                    <Badge variant="secondary">
                      {teacher.category} · {teacher.level}
                    </Badge>
                  </div>
                ))}
                {teachers.length > 4 ? (
                  <a
                    href={`${ABACUS_ROUTES.teacherDashboard}?tab=teachers`}
                    className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    View all {teachers.length} teachers →
                  </a>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {students.length > 0 ? (
            <Card className="border-slate-200/80 bg-white/90">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Students snapshot</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {students.slice(0, 4).map((student) => (
                  <div
                    key={student.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{student.fullName}</p>
                      <p className="text-xs text-slate-500">{student.email}</p>
                    </div>
                    <Badge variant="secondary">
                      {student.className ? `Class ${student.className}` : student.level}
                    </Badge>
                  </div>
                ))}
                {students.length > 4 ? (
                  <a
                    href={`${ABACUS_ROUTES.teacherDashboard}?tab=students`}
                    className="text-sm font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    View all {students.length} students →
                  </a>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : activeTab === 'teachers' ? (
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">School teachers</h2>
            <p className="text-sm text-slate-600">
              All active teachers at {profile.school?.name || 'your school'}.
            </p>
          </div>

          {teachers.length === 0 ? (
            <Card className="border-dashed border-slate-200 bg-white/80">
              <CardContent className="py-12 text-center">
                <Users className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 font-medium text-slate-900">No teachers yet</p>
                <p className="mt-1 text-sm text-slate-500">
                  Teachers added in Abacus Management will appear here.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden border-slate-200/80 bg-white/90">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b bg-slate-50/90 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Login</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teachers.map((teacher) => (
                      <tr key={teacher.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-3 font-medium text-slate-900">{teacher.fullName}</td>
                        <td className="px-4 py-3 text-slate-600">{teacher.email}</td>
                        <td className="px-4 py-3 text-slate-600">{teacher.category}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline">{teacher.level}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isSchoolLogin ? 'School students' : 'My students'}
            </h2>
            <p className="text-sm text-slate-600">
              {isSchoolLogin
                ? `All students at ${profile.school?.name || 'your school'}.`
                : `Students at or below ${ceiling}${profile.school ? ` at ${profile.school.name}` : ''}. Includes earlier categories and levels automatically.`}
            </p>
          </div>

          {students.length === 0 ? (
            <Card className="border-dashed border-slate-200 bg-white/80">
              <CardContent className="py-12 text-center">
                <GraduationCap className="mx-auto h-10 w-10 text-slate-300" />
                <p className="mt-3 font-medium text-slate-900">
                  {isSchoolLogin ? 'No students yet' : 'No students assigned'}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {isSchoolLogin
                    ? 'Students added in Abacus Management will appear here.'
                    : 'Unassigned students at or below your level will appear here, or assign them from school admin.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="overflow-hidden border-slate-200/80 bg-white/90">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b bg-slate-50/90 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Name</th>
                      <th className="px-4 py-3 font-medium">Email</th>
                      <th className="px-4 py-3 font-medium">Class</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student) => (
                      <tr key={student.id} className="border-b border-slate-100 last:border-0">
                        <td className="px-4 py-3 font-medium text-slate-900">{student.fullName}</td>
                        <td className="px-4 py-3 text-slate-600">{student.email}</td>
                        <td className="px-4 py-3 text-slate-600">{student.className || '—'}</td>
                        <td className="px-4 py-3 text-slate-600">{student.category}</td>
                        <td className="px-4 py-3">
                          <Badge variant="outline">{student.level}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </AbacusTeacherChrome>
  );
}
