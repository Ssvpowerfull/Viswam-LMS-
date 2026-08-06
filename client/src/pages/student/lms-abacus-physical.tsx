import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { PHYSICAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function Content() {
  const { profile } = useAbacusPortal({ role: 'student', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="physical-practice" profile={profile} exitHref={LMS_ABACUS_ROUTES.student.practice} />;
}

export default function StudentLmsAbacusPhysicalPage() {
  usePageTitle(PHYSICAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout
      title={PHYSICAL_PRACTICE_LABEL}
      fullBleed
      hideChrome
      showModeSubNav={false}
      requiredRole="student"
      backHref={LMS_ABACUS_ROUTES.student.practice}
      backLabel="Back to Practice"
    >
      <Content />
    </LmsAbacusModuleLayout>
  );
}
