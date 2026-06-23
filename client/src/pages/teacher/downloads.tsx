import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function TeacherDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary scope="teacher" browseOttHref="/teacher/dashboard?tab=content" />
    </DesktopAppPageShell>
  );
}
