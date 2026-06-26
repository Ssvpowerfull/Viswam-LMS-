import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { ASSIGNMENT_LABEL } from '@/lib/abacus-practice-labels';

function AbacusAssessmentContent() {
  const { profile } = useAbacusPortal({ strict: false });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="assessment" profile={profile} />;
}

export default function AbacusAssessmentPage() {
  usePageTitle(ASSIGNMENT_LABEL);
  return (
    <AbacusModuleLayout page="assessment" title={ASSIGNMENT_LABEL} wide requiredRole="student">
      <AbacusAssessmentContent />
    </AbacusModuleLayout>
  );
}
