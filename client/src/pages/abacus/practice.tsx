import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { DIGITAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';

function AbacusPracticeContent() {
  const { profile } = useAbacusPortal({ strict: false });
  if (!profile) return null;
  return <AbacusPracticeFlow mode="practice" profile={profile} />;
}

export default function AbacusPracticePage() {
  usePageTitle(DIGITAL_PRACTICE_LABEL);
  return (
    <AbacusModuleLayout page="practice" title={DIGITAL_PRACTICE_LABEL} wide>
      <AbacusPracticeContent />
    </AbacusModuleLayout>
  );
}
