import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { TeacherOmrLeaderboardScreen } from '@/src/components/omr/OmrLeaderboardViews';

export default function TeacherOmrLeaderboardRoute() {
  return (
    <OmrAccessGate>
      <TeacherOmrLeaderboardScreen />
    </OmrAccessGate>
  );
}
