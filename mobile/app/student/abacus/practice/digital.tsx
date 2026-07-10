import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus/practice';

export default function StudentLmsAbacusDigitalPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="practice"
      portalRole="student"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
