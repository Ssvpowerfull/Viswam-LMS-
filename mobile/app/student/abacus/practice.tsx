import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus';

export default function StudentLmsAbacusPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="practice"
      portalRole="student"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
