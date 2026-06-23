import { Suspense, lazy } from "react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";

const SuperAdminContentStudioManager = lazy(async () => {
  const mod = await import("@/components/super-admin/ProductCurriculumHub");
  return { default: mod.default };
});

/** Desktop (.exe) Content studio — inline editor matching mobile content screen. */
export default function SuperAdminContentStudioMobile({ onBack }: { onBack?: () => void }) {
  return (
    <SuperAdminPageShell
      title="Content studio"
      subtitle="Curriculum uploads and learning paths"
      onBack={onBack}
      showBack={Boolean(onBack)}
    >
      <Suspense
        fallback={
          <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading content studio…
          </div>
        }
      >
        <div className="viswam-sa-light -mx-2 rounded-2xl border p-2" style={{ borderColor: "var(--m-border)" }}>
          <SuperAdminContentStudioManager />
        </div>
      </Suspense>
    </SuperAdminPageShell>
  );
}
