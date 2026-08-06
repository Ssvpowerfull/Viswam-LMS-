import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { AbacusPracticeFlow } from '@/components/abacus/AbacusPracticeFlow';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { PHYSICAL_PRACTICE_LABEL } from '@/lib/abacus-practice-labels';

function AbacusPhysicalPracticeContent() {
  const { profile } = useAbacusPortal({ strict: false });
  if (!profile) return null;
  return (
    <AbacusPracticeFlow
      mode="physical-practice"
      profile={profile}
      exitHref={ABACUS_ROUTES.practice}
    />
  );
}

export default function AbacusPhysicalPracticePage() {
  usePageTitle(PHYSICAL_PRACTICE_LABEL);
  return (
    <AbacusModuleLayout page="physical" title={PHYSICAL_PRACTICE_LABEL} wide>
      <AbacusPhysicalPracticeContent />
    </AbacusModuleLayout>
  );
}
