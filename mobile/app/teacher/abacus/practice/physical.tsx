import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/teacher/abacus/practice';

export default function TeacherLmsAbacusPhysicalPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="physical-practice"
      portalRole="teacher"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
