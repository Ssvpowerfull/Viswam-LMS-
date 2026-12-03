import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { TeacherOmrResultsScreen } from '@/src/components/omr/OmrResultsViews';

export default function TeacherOmrResultsRoute() {
  return (
    <OmrAccessGate>
      <TeacherOmrResultsScreen />
    </OmrAccessGate>
  );
}
