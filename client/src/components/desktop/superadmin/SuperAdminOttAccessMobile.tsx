import { Suspense, lazy } from "react";
import { PlayCircle } from "lucide-react";
import { SaLinkTile } from "./ui";
import { SuperAdminPageShell } from "./SuperAdminPageShell";

const OttSchoolAccessPanel = lazy(
  () => import("@/components/super-admin/OttSchoolAccessPanel"),
);
const SuperAdminQuotaRequests = lazy(
  () => import("@/components/super-admin/SuperAdminQuotaRequests"),
);

/** Desktop (.exe) — standalone OTT school access (same module as mobile /super-admin/ott-access). */
export default function SuperAdminOttAccessMobile({
  onBack,
  onOpenOttStudio,
}: {
  onBack?: () => void;
  onOpenOttStudio?: () => void;
}) {
  return (
    <SuperAdminPageShell
      title="OTT school access"
      subtitle="Download / stream / hybrid, screen protection, quotas, and hide rules per school"
      badge="OTT"
      onBack={onBack}
      showBack={Boolean(onBack)}
    >
      {onOpenOttStudio ? (
        <SaLinkTile
          title="Viswam OTT Studio"
          subtitle="Upload videos and manage the catalog"
          icon={PlayCircle}
          onClick={onOpenOttStudio}
        />
      ) : null}
      <Suspense
        fallback={
          <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading school access…
          </div>
        }
      >
        <OttSchoolAccessPanel embedded editorVariant="desktop" onOpenCatalog={onOpenOttStudio} />
      </Suspense>
      {/* NEW-WIRE-03: school admins' and teachers' "more quota" requests land here (was never shown). */}
      <section aria-labelledby="sa-quota-requests" className="mt-6">
        <h2 id="sa-quota-requests" className="mb-2 text-base font-semibold" style={{ color: "var(--m-text)" }}>
          Quota reset requests
        </h2>
        <Suspense fallback={null}>
          <SuperAdminQuotaRequests />
        </Suspense>
      </section>
    </SuperAdminPageShell>
  );
}
