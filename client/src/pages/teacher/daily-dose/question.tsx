import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { QuestionOfTheDayView } from "@/components/daily-dose/QuestionOfTheDayView";

export default function TeacherQuestionOfTheDayPage() {
  return (
    <DesktopAppPageShell>
      <QuestionOfTheDayView role="teacher" />
    </DesktopAppPageShell>
  );
}
