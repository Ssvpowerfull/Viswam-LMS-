import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { AdminOmrLeaderboardScreen } from '@/src/components/omr/OmrLeaderboardViews';

export default function AdminOmrLeaderboardRoute() {
  return (
    <OmrAccessGate>
      <AdminOmrLeaderboardScreen />
    </OmrAccessGate>
  );
}
