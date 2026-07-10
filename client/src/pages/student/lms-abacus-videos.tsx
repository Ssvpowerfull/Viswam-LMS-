import { AbacusVideosContent } from '@/components/abacus/AbacusVideosContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function StudentLmsAbacusVideosPage() {
  usePageTitle('Videos');

  return (
    <LmsAbacusModuleLayout title="Videos" wide requiredRole="student">
      <AbacusVideosContent role="student" />
    </LmsAbacusModuleLayout>
  );
}
