import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';
import { useAuth } from '@/src/lib/auth';
import {
  hasAbacusAccess,
  isLmsAbacusEmbed,
  isStandaloneAbacusPortal,
  schoolHasOmrAccess,
} from '@/src/lib/product-access';

function myReportsHrefForUser(user: ReturnType<typeof useAuth>['user']): string | null {
  if (!user || user.role !== 'student' || !hasAbacusAccess(user)) return null;
  if (isLmsAbacusEmbed(user)) return '/student/abacus/practice/results';
  if (isStandaloneAbacusPortal(user)) return '/abacus/student/results';
  return '/student/abacus/practice/results';
}

export function StudentProfileScreen() {
  const { user } = useAuth();
  const myReportsHref = myReportsHrefForUser(user);
  const omr = schoolHasOmrAccess(user);

  return (
    <StreamingAccountScreen
      audience="student"
      fallbackName="Student"
      roleCaption="Student"
      myReportsHref={myReportsHref}
      omrResultsHref={omr ? '/student/omr' : null}
      omrLeaderboardHref={omr ? '/student/omr-leaderboard' : null}
    />
  );
}
