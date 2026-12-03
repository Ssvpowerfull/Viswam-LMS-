import { AbacusVideosContent } from '@/components/abacus/AbacusVideosContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function TeacherLmsAbacusVideosPage() {
  usePageTitle('Video Classes');

  return (
    <LmsAbacusModuleLayout title="Video Classes" wide fullBleed requiredRole="teacher">
      <AbacusVideosContent role="teacher" />
    </LmsAbacusModuleLayout>
  );
}
