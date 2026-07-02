import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus';

export default function StudentLmsAbacusAssessment() {
  return (
    <LmsAbacusPracticeScreen
      mode="assessment"
      portalRole="student"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
