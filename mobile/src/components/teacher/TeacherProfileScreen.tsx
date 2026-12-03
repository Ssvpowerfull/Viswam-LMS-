import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';
import { useAuth } from '@/src/lib/auth';
import { schoolHasOmrAccess, showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';

export function TeacherProfileScreen() {
  const { user } = useAuth();
  const abacus = showTeacherLmsAbacusFeatures(user);
  const omr = schoolHasOmrAccess(user);

  return (
    <StreamingAccountScreen
      audience="teacher"
      fallbackName="Teacher"
      studentReportsHref={abacus ? '/teacher/abacus/reports' : null}
      myReportsHref={abacus ? '/teacher/abacus/practice/results' : null}
      omrScannerHref={omr ? '/teacher/omr' : null}
      omrResultsHref={omr ? '/teacher/omr-results' : null}
      omrLeaderboardHref={omr ? '/teacher/omr-leaderboard' : null}
    />
  );
}
