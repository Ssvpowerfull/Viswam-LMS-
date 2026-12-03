import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { StudentOmrResultsScreen } from '@/src/components/omr/OmrResultsViews';

export default function StudentOmrRoute() {
  return (
    <OmrAccessGate>
      <StudentOmrResultsScreen />
    </OmrAccessGate>
  );
}
