import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DailyDoseHubScreen } from "@/components/daily-dose/DailyDoseHubScreen";

export default function StudentDailyDoseHubPage() {
  return (
    <DesktopAppPageShell>
      <DailyDoseHubScreen role="student" />
    </DesktopAppPageShell>
  );
}
