import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { WordOfTheDayView } from "@/components/daily-dose/WordOfTheDayView";

export default function StudentWordOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <WordOfTheDayView role="student" />
    </DesktopAppPageShell>
  );
}
