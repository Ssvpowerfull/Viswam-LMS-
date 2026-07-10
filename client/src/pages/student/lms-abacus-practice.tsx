import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { DIGITAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function Content() {
  const { profile } = useAbacusPortal({ role: 'student', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="practice" profile={profile} />;
}

export default function StudentLmsAbacusPracticePage() {
  usePageTitle(DIGITAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout
      title={DIGITAL_PRACTICE_LABEL}
      wide
      requiredRole="student"
      backHref={LMS_ABACUS_ROUTES.student.practice}
      backLabel="Back to Practice"
    >
      <Content />
    </LmsAbacusModuleLayout>
  );
}
