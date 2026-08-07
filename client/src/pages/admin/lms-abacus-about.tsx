import { AbacusAboutContent } from '@/components/abacus/AbacusAboutContent';
import { LmsAbacusModuleLayout } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';

export default function AdminLmsAbacusAboutPage() {
  usePageTitle('About Abacus');

  return (
    <LmsAbacusModuleLayout
      title="About Abacus"
      wide
      fullBleed
      requiredRole="admin"
      showModeSubNav={false}
    >
      <AbacusAboutContent />
    </LmsAbacusModuleLayout>
  );
}
