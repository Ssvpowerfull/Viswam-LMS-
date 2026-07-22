import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function AdminDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary role="admin" browseOttHref="/admin/dashboard?tab=learning-paths" />
    </DesktopAppPageShell>
  );
}
