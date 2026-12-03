import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';
import { useAuth } from '@/src/lib/auth';
import { schoolHasOmrAccess } from '@/src/lib/product-access';

export function AdminProfileScreen() {
  const { user } = useAuth();
  const omr = schoolHasOmrAccess(user);

  return (
    <StreamingAccountScreen
      audience="admin"
      fallbackName="School admin"
      omrResultsHref={omr ? '/admin/omr' : null}
      omrLeaderboardHref={omr ? '/admin/omr-leaderboard' : null}
      omrSchoolResultsHref={omr ? '/admin/school-results' : null}
    />
  );
}
