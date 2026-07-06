import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DailyDoseHubScreen } from "@/components/daily-dose/DailyDoseHubScreen";

export default function AdminDailyDoseHubPage() {
  return (
    <DesktopAppPageShell>
      <DailyDoseHubScreen role="admin" />
    </DesktopAppPageShell>
  );
}
