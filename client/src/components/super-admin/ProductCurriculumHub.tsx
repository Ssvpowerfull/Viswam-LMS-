import ProductCurriculumPanel from "@/components/super-admin/product-curriculum-panel";
import SuperAdminLearningPaths from "@/components/super-admin/super-admin-learning-paths";

export default function ProductCurriculumHub() {
  return (
    <div className="sa-premium-scope w-full max-w-[1920px] mx-auto pb-12 space-y-16">
      <div>
        <p className="text-xs font-medium uppercase tracking-widest text-[var(--brand-emerald)] mb-1">
          Content studio
        </p>
        <h1 className="text-2xl font-semibold text-[var(--brand-navy)] tracking-tight">
          Curriculum, uploads & learning paths
        </h1>
        <p className="text-sm text-slate-500 mt-2 max-w-2xl">
          Provision classes and subjects, upload PDF chapters with preview, then add YouTube learning
          paths — all on one page.
        </p>
      </div>

      <ProductCurriculumPanel />

      <section className="space-y-6 border-t border-slate-200/80 pt-12">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-[var(--brand-emerald)] mb-1">
            Step 4
          </p>
          <h2 className="text-xl font-semibold text-[var(--brand-navy)] tracking-tight">
            Learning paths
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Add YouTube lesson links for the same product, class, and subject.
          </p>
        </div>
        <SuperAdminLearningPaths />
      </section>
    </div>
  );
}
