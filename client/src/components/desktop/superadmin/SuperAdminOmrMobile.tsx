import { Suspense, lazy, useRef } from "react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";
import type { OmrAssessmentManagementHandle } from "@/components/super-admin/omr-assessment-management";

const OmrAssessmentManagement = lazy(
  () => import("@/components/super-admin/omr-assessment-management"),
);

/** Desktop (.exe) OMR Assessments — any product + stream or catalog subject. */
export default function SuperAdminOmrMobile({ onBack }: { onBack?: () => void }) {
  const omr = useRef<OmrAssessmentManagementHandle>(null);

  // Unwind the module's own screens first — a report backs out to the reports
  // list, not to the modules home three screens away.
  const handleBack = () => {
    if (omr.current?.goBack()) return;
    onBack?.();
  };

  return (
    <SuperAdminPageShell
      title="OMR Results"
      subtitle="Create papers, assign by program or subject, and open scanned sheet results."
      onBack={handleBack}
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
          <OmrAssessmentManagement ref={omr} />
        </div>
      </Suspense>
    </SuperAdminPageShell>
  );
}
