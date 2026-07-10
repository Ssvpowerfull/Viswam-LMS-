import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus/practice';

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
