import { AbacusAboutContent } from '@/components/abacus/AbacusAboutContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function TeacherLmsAbacusAboutPage() {
  usePageTitle('About Abacus');

  return (
    <LmsAbacusModuleLayout title="About Abacus" wide requiredRole="teacher">
      <AbacusAboutContent />
    </LmsAbacusModuleLayout>
  );
}
