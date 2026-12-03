import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { AdminOmrResultsScreen } from '@/src/components/omr/OmrResultsViews';

export default function AdminOmrRoute() {
  return (
    <OmrAccessGate>
      <AdminOmrResultsScreen />
    </OmrAccessGate>
  );
}
