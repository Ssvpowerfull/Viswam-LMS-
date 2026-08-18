import { useLocation, useSearch } from "wouter";
import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { OmrResultsHub } from "@/components/omr/OmrResultsHub";
import { isFromAccountSearch } from "@/lib/account-navigation";
import { usePageTitle } from "@/hooks/use-page-title";

export default function AdminOmrResultsPage() {
  usePageTitle("OMR Results");
  const [, setLocation] = useLocation();
  const fromAccount = isFromAccountSearch(useSearch());

  return (
    <DesktopAppPageShell>
      <OmrResultsHub
        audience="admin"
        onBack={() => setLocation(fromAccount ? "/admin/dashboard?tab=account" : "/admin/dashboard")}
      />
    </DesktopAppPageShell>
  );
}
