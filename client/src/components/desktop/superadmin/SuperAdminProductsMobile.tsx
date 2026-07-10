import { Suspense, lazy } from "react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";

const ProductManagement = lazy(() => import("@/components/super-admin/ProductManagement"));

/** Desktop (.exe) Products — matches mobile super-admin products screen. */
export default function SuperAdminProductsMobile({ onBack }: { onBack?: () => void }) {
  return (
    <SuperAdminPageShell
      title="Products"
      subtitle="Learning products schools subscribe to"
      onBack={onBack}
      showBack={Boolean(onBack)}
    >
      <Suspense
        fallback={
          <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
            Loading products…
          </div>
        }
      >
        <div className="viswam-sa-light -mx-2 rounded-2xl border p-2" style={{ borderColor: "var(--m-border)" }}>
          <ProductManagement embedded />
        </div>
      </Suspense>
    </SuperAdminPageShell>
  );
}
