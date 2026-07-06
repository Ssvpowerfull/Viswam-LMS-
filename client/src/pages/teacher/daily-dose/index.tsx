import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DailyDoseHubScreen } from "@/components/daily-dose/DailyDoseHubScreen";

export default function TeacherDailyDoseHubPage() {
  return (
    <DesktopAppPageShell>
      <DailyDoseHubScreen role="teacher" />
    </DesktopAppPageShell>
  );
}
