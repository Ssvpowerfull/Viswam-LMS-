import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function TeacherDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary role="teacher" browseOttHref="/teacher/dashboard?tab=content" />
    </DesktopAppPageShell>
  );
}
