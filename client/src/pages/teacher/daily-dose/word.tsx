import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { WordOfTheDayView } from "@/components/daily-dose/WordOfTheDayView";

export default function TeacherWordOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <WordOfTheDayView role="teacher" />
    </DesktopAppPageShell>
  );
}
