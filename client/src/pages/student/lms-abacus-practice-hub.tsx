import { AbacusPracticeHub } from '@/components/abacus/AbacusPracticeHub';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function StudentLmsAbacusPracticeHubPage() {
  usePageTitle('Practice');

  return (
    <LmsAbacusModuleLayout title="Practice" wide fullBleed requiredRole="student">
      <p className="mb-4 text-sm text-slate-600">
        Choose how you want to practice — on screen, with your physical abacus, or through assigned work.
      </p>
      <AbacusPracticeHub role="student" />
    </LmsAbacusModuleLayout>
  );
}
