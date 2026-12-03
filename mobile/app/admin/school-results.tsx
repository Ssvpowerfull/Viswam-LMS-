import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { AdminSchoolResultsScreen } from '@/src/components/omr/OmrLeaderboardViews';

export default function AdminSchoolResultsRoute() {
  return (
    <OmrAccessGate>
      <AdminSchoolResultsScreen />
    </OmrAccessGate>
  );
}
