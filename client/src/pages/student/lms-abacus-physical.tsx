import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { PHYSICAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';

function Content() {
  const { profile } = useAbacusPortal({ role: 'student', strict: true });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="physical-practice" profile={profile} />;
}

export default function StudentLmsAbacusPhysicalPage() {
  usePageTitle(PHYSICAL_PRACTICE_LABEL);
  return (
    <LmsAbacusModuleLayout title={PHYSICAL_PRACTICE_LABEL} wide requiredRole="student">
      <Content />
    </LmsAbacusModuleLayout>
  );
}
