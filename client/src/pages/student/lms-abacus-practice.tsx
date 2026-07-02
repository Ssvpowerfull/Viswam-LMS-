import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { DIGITAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';

function Content() {
  const { profile } = useAbacusPortal({ role: 'student', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="practice" profile={profile} />;
}

export default function StudentLmsAbacusPracticePage() {
  usePageTitle(DIGITAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout title={DIGITAL_PRACTICE_LABEL} wide requiredRole="student">
      <Content />
    </LmsAbacusModuleLayout>
  );
}
