import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { WordOfTheDayView } from "@/components/daily-dose/WordOfTheDayView";

export default function AdminWordOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <WordOfTheDayView role="admin" />
    </DesktopAppPageShell>
  );
}
