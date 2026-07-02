import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/student/abacus';

export default function StudentLmsAbacusPhysical() {
  return (
    <LmsAbacusPracticeScreen
      mode="physical-practice"
      portalRole="student"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
