import { ArrowLeft } from 'lucide-react';
import { useLocation } from 'wouter';
import { AbacusAboutContent } from '@/components/abacus/AbacusAboutContent';
import { Button } from '@/components/ui/button';
import { abacusPageBg } from '@/lib/abacus-theme';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { usePageTitle } from '@/hooks/use-page-title';

export default function AdminLmsAbacusAboutPage() {
  usePageTitle('About Abacus');
  const [, setLocation] = useLocation();

  return (
    <div className="abacus-page-shell min-h-screen pb-28" style={{ backgroundColor: abacusPageBg() }}>
      <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6 sm:py-6">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mb-3 -ml-2"
          onClick={() => setLocation(LMS_ABACUS_ROUTES.admin.hub)}
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          Back to Abacus
        </Button>
        <AbacusAboutContent />
      </div>
    </div>
  );
}
