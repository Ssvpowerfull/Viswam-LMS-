import { OmrAccessGate } from '@/src/components/omr/OmrAccessGate';
import { TeacherOmrScannerScreen } from '@/src/components/omr/TeacherOmrScannerScreen';

/** Teacher OMR Scanner — opened from Account (not a bottom-nav tab). */
export default function TeacherOmrRoute() {
  return (
    <OmrAccessGate>
      <TeacherOmrScannerScreen />
    </OmrAccessGate>
  );
}
