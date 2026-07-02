import { useLocation } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { AbacusAboutContent } from '@/components/abacus/AbacusAboutContent';
import { LmsAbacusModuleLayout, lmsAbacusAboutBackPath } from '@/components/abacus/LmsAbacusModuleLayout';
import { usePageTitle } from '@/hooks/use-page-title';
import { Button } from '@/components/ui/button';

export default function TeacherLmsAbacusAboutPage() {
  usePageTitle('About Abacus');
  const [, setLocation] = useLocation();

  return (
    <LmsAbacusModuleLayout title="About Abacus" wide requiredRole="teacher">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mb-4 -ml-2"
        onClick={() => setLocation(lmsAbacusAboutBackPath('teacher'))}
      >
        <ArrowLeft className="mr-1 h-4 w-4" />
        Back to My Classes
      </Button>
      <AbacusAboutContent />
    </LmsAbacusModuleLayout>
  );
}
