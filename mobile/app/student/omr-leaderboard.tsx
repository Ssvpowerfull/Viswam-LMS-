import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { StudentOmrLeaderboardScreen } from '@/src/components/omr/OmrLeaderboardViews';

export default function StudentOmrLeaderboardRoute() {
  return (
    <OmrAccessGate>
      <StudentOmrLeaderboardScreen />
    </OmrAccessGate>
  );
}
