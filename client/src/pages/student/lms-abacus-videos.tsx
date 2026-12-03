import { AbacusVideosContent } from '@/components/abacus/AbacusVideosContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function StudentLmsAbacusVideosPage() {
  usePageTitle('Video Classes');

  return (
    <LmsAbacusModuleLayout title="Video Classes" wide fullBleed requiredRole="student">
      <AbacusVideosContent role="student" />
    </LmsAbacusModuleLayout>
  );
}
