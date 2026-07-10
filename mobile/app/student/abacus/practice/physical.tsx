import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus/practice';

export default function StudentLmsAbacusPhysicalPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="physical-practice"
      portalRole="student"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
