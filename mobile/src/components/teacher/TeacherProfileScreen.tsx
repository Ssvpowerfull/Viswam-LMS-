import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';
import { useAuth } from '@/src/lib/auth';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';

export function TeacherProfileScreen() {
  const { user } = useAuth();
  const abacus = showTeacherLmsAbacusFeatures(user);

  return (
    <StreamingAccountScreen
      audience="teacher"
      fallbackName="Teacher"
      studentReportsHref={abacus ? '/teacher/abacus/reports' : null}
      myReportsHref={abacus ? '/teacher/abacus/practice/results' : null}
      omrScannerHref="/teacher/omr"
      omrResultsHref="/teacher/omr-results"
      omrLeaderboardHref="/teacher/omr-leaderboard"
    />
  );
}
