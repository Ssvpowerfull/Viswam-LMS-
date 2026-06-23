import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { DesktopDownloadsLibrary } from "@/components/desktop/DesktopDownloadsLibrary";

export default function AdminDownloadsPage() {
  return (
    <DesktopAppPageShell>
      <DesktopDownloadsLibrary scope="admin" browseOttHref="/admin/dashboard?tab=eduott" />
    </DesktopAppPageShell>
  );
}
