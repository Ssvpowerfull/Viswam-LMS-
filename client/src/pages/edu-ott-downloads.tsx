import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function EduOTTDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary scope="student" browseOttHref="/edu-ott" />
    </DesktopAppPageShell>
  );
}
