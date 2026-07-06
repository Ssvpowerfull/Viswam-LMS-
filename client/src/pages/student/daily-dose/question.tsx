import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { QuestionOfTheDayView } from "@/components/daily-dose/QuestionOfTheDayView";

export default function StudentQuestionOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <QuestionOfTheDayView role="student" />
    </DesktopAppPageShell>
  );
}
