import { AbacusPracticeResultsSection } from '@/components/abacus/AbacusPracticeResultsSection';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function StudentLmsAbacusPracticeResultsPage() {
  usePageTitle('My results');

  return (
    <LmsAbacusModuleLayout title="My results" requiredRole="student" showModeSubNav={false}>
      <p className="mb-4 text-sm text-slate-600">
        Scores from practice and assessment sessions you completed on this account.
      </p>
      <AbacusPracticeResultsSection role="student" />
    </LmsAbacusModuleLayout>
  );
}
