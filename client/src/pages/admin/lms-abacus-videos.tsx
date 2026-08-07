import { AbacusVideosContent } from '@/components/abacus/AbacusVideosContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function AdminLmsAbacusVideosPage() {
  usePageTitle('Video Classes');

  return (
    <LmsAbacusModuleLayout
      title="Video Classes"
      wide
      fullBleed
      requiredRole="admin"
      showModeSubNav={false}
    >
      <AbacusVideosContent role="admin" />
    </LmsAbacusModuleLayout>
  );
}
