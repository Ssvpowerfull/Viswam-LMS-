import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';

export function AdminProfileScreen() {
  return (
    <StreamingAccountScreen
      audience="admin"
      fallbackName="School admin"
      omrResultsHref="/admin/omr"
      omrLeaderboardHref="/admin/omr-leaderboard"
      omrSchoolResultsHref="/admin/school-results"
    />
  );
}
