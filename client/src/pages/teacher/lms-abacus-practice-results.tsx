import { useSearch } from 'wouter';
import { AbacusPracticeResultsSection } from '@/components/abacus/AbacusPracticeResultsSection';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';
import { isFromAccountSearch } from '@/lib/account-navigation';

export default function TeacherLmsAbacusPracticeResultsPage() {
  usePageTitle('My Results');
  const fromAccount = isFromAccountSearch(useSearch());

  return (
    <LmsAbacusModuleLayout
      title="My Results"
      wide
      fullBleed
      requiredRole="teacher"
      showModeSubNav={false}
      backHref={fromAccount ? '/teacher/dashboard?tab=account' : undefined}
      backLabel={fromAccount ? 'Back to Account' : undefined}
    >
      <p className="mb-4 text-sm text-slate-600">
        Scores from practice and assessment sessions you completed on this account.
      </p>
      <AbacusPracticeResultsSection role="teacher" />
    </LmsAbacusModuleLayout>
  );
}
