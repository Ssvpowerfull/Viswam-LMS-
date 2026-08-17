import { Suspense, lazy } from "react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";

const OmrAssessmentManagement = lazy(
  () => import("@/components/super-admin/omr-assessment-management"),
);

/** Desktop (.exe) OMR Assessments — any product + stream or catalog subject. */
export default function SuperAdminOmrMobile({ onBack }: { onBack?: () => void }) {
  return (
    <SuperAdminPageShell
      title="OMR Results"
      subtitle="Create papers, assign by program or subject, and open scanned sheet results."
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
