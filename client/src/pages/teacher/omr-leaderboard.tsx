import { useLocation, useSearch } from "wouter";
import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { OmrLeaderboardHub } from "@/components/omr/OmrLeaderboardHub";
import { isFromAccountSearch } from "@/lib/account-navigation";
import { usePageTitle } from "@/hooks/use-page-title";

export default function TeacherOmrLeaderboardPage() {
  usePageTitle("Leaderboard");
  const [, setLocation] = useLocation();
  const fromAccount = isFromAccountSearch(useSearch());

  return (
    <DesktopAppPageShell>
      <OmrLeaderboardHub
        audience="teacher"
        onBack={() => setLocation(fromAccount ? "/teacher/dashboard?tab=account" : "/teacher/dashboard")}
      />
    </DesktopAppPageShell>
  );
}
