import { Suspense, lazy } from "react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";

const OmrAssessmentManagement = lazy(
  () => import("@/components/super-admin/omr-assessment-management"),
);

/** Desktop (.exe) OMR Assessments — Program grouping + M/MP/MBIC/MBIPC/MPC/MBC streams. */
export default function SuperAdminOmrMobile({ onBack }: { onBack?: () => void }) {
  return (
    <SuperAdminPageShell
      title="OMR Assessments"
      subtitle="Programs grouped (Risers, Winners, …). Streams: M, MP, MBIC, MBIPC, MPC, MBC."
      onBack={onBack}
      showBack={Boolean(onBack)}
    >
      <Suspense
        fallback={
          <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading OMR assessments…
          </div>
        }
      >
        <div
          className="viswam-sa-light -mx-2 rounded-2xl border p-2"
          style={{ borderColor: "var(--m-border)" }}
        >
          <OmrAssessmentManagement />
        </div>
      </Suspense>
    </SuperAdminPageShell>
  );
}
