import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { PHYSICAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function Content() {
  const { profile } = useAbacusPortal({ role: 'teacher', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="physical-practice" profile={profile} exitHref={LMS_ABACUS_ROUTES.teacher.practice} />;
}

export default function TeacherLmsAbacusPhysicalPage() {
  usePageTitle(PHYSICAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout
      title={PHYSICAL_PRACTICE_LABEL}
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
