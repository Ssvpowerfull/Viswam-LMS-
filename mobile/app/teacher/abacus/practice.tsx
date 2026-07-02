import { LmsAbacusPracticeScreen } from '@/src/components/abacus/LmsAbacusPracticeScreen';

const ROUTE_BASE = '/teacher/abacus';

export default function TeacherLmsAbacusPractice() {
  return (
    <LmsAbacusPracticeScreen
      mode="practice"
      portalRole="teacher"
      routeBase={ROUTE_BASE}
      badge="Abacus"
    />
  );
}
