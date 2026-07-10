import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { DIGITAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function Content() {
  const { profile } = useAbacusPortal({ role: 'teacher', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="practice" profile={profile} />;
}

export default function TeacherLmsAbacusPracticePage() {
  usePageTitle(DIGITAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout
      title={DIGITAL_PRACTICE_LABEL}
      wide
      requiredRole="teacher"
      backHref={LMS_ABACUS_ROUTES.teacher.practice}
      backLabel="Back to Practice"
    >
      <Content />
    </LmsAbacusModuleLayout>
  );
}
