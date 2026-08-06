import { AbacusTeacherToolContent } from '@/pages/abacus/teacher-tool';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { TEACHER_TOOL_LABEL } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function Content() {
  const { profile } = useAbacusPortal({ role: 'teacher', strict: true });
  if (!profile) return null;
  return (
    <AbacusTeacherToolContent
      profile={profile}
      backHref={LMS_ABACUS_ROUTES.teacher.practice}
    />
  );
}

export default function TeacherLmsAbacusToolPage() {
  usePageTitle(TEACHER_TOOL_LABEL);
  return (
    <LmsAbacusModuleLayout
      title={TEACHER_TOOL_LABEL}
      fullBleed
      hideChrome
      showModeSubNav={false}
      requiredRole="teacher"
      backHref={LMS_ABACUS_ROUTES.teacher.practice}
      backLabel="Back to Practice"
    >
      <Content />
    </LmsAbacusModuleLayout>
  );
}
