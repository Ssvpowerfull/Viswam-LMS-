import ProductCurriculumPanel from "@/components/super-admin/product-curriculum-panel";
import SuperAdminLearningPaths from "@/components/super-admin/super-admin-learning-paths";

export default function ProductCurriculumHub() {
  return (
    <div className="sa-premium-scope w-full max-w-[1920px] mx-auto pb-12 space-y-16">
      <div>
        <p className="text-xs font-medium uppercase tracking-widest text-[var(--brand-emerald-strong)] mb-1">
          Content studio
        </p>
        <h1 className="text-2xl font-semibold text-[var(--brand-navy)] tracking-tight">
          Curriculum, uploads & learning paths
        </h1>
        <p className="text-sm text-slate-500 mt-2 max-w-2xl">
          Provision classes and subjects, upload PDF or Excel chapters (and other documents), then add
          YouTube learning paths — all on one page.
        </p>
      </div>

      <ProductCurriculumPanel />

      <section className="space-y-4 border-t border-slate-200/80 pt-12">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-[var(--brand-gold)] mb-1">
            Step 4 · Browse
          </p>
          <h2 className="text-xl font-semibold text-[var(--brand-navy)] tracking-tight">
            Learning paths
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Same program → topic → content flow as the mobile app. Use Manage library to add or edit
            YouTube links in catalog sequence order.
          </p>
        </div>
        <SuperAdminLearningPaths />
      </section>
    </div>
  );
}
