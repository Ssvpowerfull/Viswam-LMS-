import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';

export function TeacherProfileScreen() {
  return (
    <StreamingAccountScreen
      audience="teacher"
      fallbackName="Teacher"
      omrScannerHref="/teacher/omr"
      omrResultsHref="/teacher/omr-results"
    />
  );
}
