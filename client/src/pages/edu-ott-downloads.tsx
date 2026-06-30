import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function EduOTTDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary role="student" browseOttHref="/edu-ott" />
    </DesktopAppPageShell>
  );
}
