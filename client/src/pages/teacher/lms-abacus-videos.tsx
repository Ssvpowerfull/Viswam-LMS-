import { AbacusVideosContent } from '@/components/abacus/AbacusVideosContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function TeacherLmsAbacusVideosPage() {
  usePageTitle('Videos');

  return (
    <LmsAbacusModuleLayout title="Videos" wide requiredRole="teacher">
      <AbacusVideosContent role="teacher" />
    </LmsAbacusModuleLayout>
  );
}
