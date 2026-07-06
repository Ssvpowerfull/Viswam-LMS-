import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { QuestionOfTheDayView } from "@/components/daily-dose/QuestionOfTheDayView";

export default function AdminQuestionOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <QuestionOfTheDayView role="admin" />
    </DesktopAppPageShell>
  );
}
