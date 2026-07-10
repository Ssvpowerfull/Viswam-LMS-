import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/teacher/abacus/practice';

export default function TeacherLmsAbacusDigitalPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="practice"
      portalRole="teacher"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
