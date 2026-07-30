import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';
import { useAuth } from '@/src/lib/auth';
import {
  hasAbacusAccess,
  isLmsAbacusEmbed,
  isStandaloneAbacusPortal,
} from '@/src/lib/product-access';

function studentReportsHrefForUser(user: ReturnType<typeof useAuth>['user']): string | null {
  if (!user || user.role !== 'student' || !hasAbacusAccess(user)) return null;
  if (isLmsAbacusEmbed(user)) return '/student/abacus/practice/results';
  if (isStandaloneAbacusPortal(user)) return '/abacus/student/results';
  return '/student/abacus/practice/results';
}

export function StudentProfileScreen() {
  const { user } = useAuth();
  const studentReportsHref = studentReportsHrefForUser(user);

  return (
    <StreamingAccountScreen
      audience="student"
      fallbackName="Student"
      roleCaption="Student"
      studentReportsHref={studentReportsHref}
      omrResultsHref="/student/omr"
    />
  );
}
