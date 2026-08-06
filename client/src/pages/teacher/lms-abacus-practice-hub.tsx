import { AbacusPracticeHub } from '@/components/abacus/AbacusPracticeHub';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function TeacherLmsAbacusPracticeHubPage() {
  usePageTitle('Practice');

  return (
    <LmsAbacusModuleLayout title="Practice" wide fullBleed requiredRole="teacher">
      <p className="mb-4 text-sm text-slate-600">
        Open the teacher tool or try practice modes at your level.
      </p>
      <AbacusPracticeHub role="teacher" />
    </LmsAbacusModuleLayout>
  );
}
