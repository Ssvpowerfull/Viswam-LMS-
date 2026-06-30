import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Layers, PersonStanding, School, Users } from "lucide-react";
import { fetchAdminProductWorkspace } from "@/lib/products";
import {
  fetchAdminTeachers,
  summarizeTeacherAssignments,
  type AdminTeacherRow,
} from "@/lib/admin-teachers";

function SummaryChip({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: typeof Users;
}) {
  return (
    <div
      className="flex flex-1 flex-col items-center gap-0.5 rounded-xl border px-1.5 py-2.5"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <Icon className="h-3.5 w-3.5" style={{ color: "var(--m-accent)" }} />
      <span className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
        {value}
      </span>
      <span className="text-center text-[10px] font-semibold" style={{ color: "var(--m-text-muted)" }}>
        {label}
      </span>
    </div>
  );
}

function TeacherDetailCard({
  teacher,
  productCatalog,
}: {
  teacher: AdminTeacherRow;
  productCatalog: { code?: string; name?: string; structureType?: string }[];
}) {
  const detail = summarizeTeacherAssignments(teacher, productCatalog);
  const inactive = teacher.isActive === false;
  const loginId = teacher.username || teacher.email || "—";

  return (
    <div
      className="rounded-[14px] border p-3.5"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{ background: "rgba(26, 53, 87, 0.08)" }}
        >
          <PersonStanding className="h-5 w-5" style={{ color: "var(--m-primary)" }} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-bold" style={{ color: "var(--m-text)" }}>
              {teacher.fullName || "Teacher"}
            </span>
            {inactive ? (
              <span
                className="shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
                style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}
              >
                Inactive
              </span>
            ) : null}
          </div>
          <p className="truncate text-xs font-medium" style={{ color: "var(--m-text-muted)" }}>
            {loginId}
          </p>
        </div>
        <div
          className="flex min-w-[52px] flex-col items-center rounded-[10px] px-2 py-1.5"
          style={{ background: "var(--m-stats-strip, rgba(26, 53, 87, 0.06))" }}
        >
          <span className="text-base font-extrabold" style={{ color: "var(--m-text)" }}>
            {detail.totalClasses}
          </span>
          <span className="text-[10px] font-medium" style={{ color: "var(--m-text-muted)" }}>
            {detail.totalClasses === 1 ? "class" : "classes"}
          </span>
        </div>
      </div>

      {detail.products.length > 0 ? (
        <div className="mt-2.5 space-y-2">
          {detail.products.map((product) => (
            <div
              key={`${teacher.id}-${product.productCode}`}
              className="rounded-lg border px-2.5 py-2"
              style={{ borderColor: "var(--m-border)" }}
            >
              <div className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--m-accent)" }} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                  {product.productName}
                </span>
                <span className="shrink-0 text-xs" style={{ color: "var(--m-text-muted)" }}>
                  {product.classCount} {product.classCount === 1 ? "class" : "classes"}
                </span>
              </div>
              {product.classLabels.length > 0 ? (
                <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--m-text-muted)" }}>
                  Teaching: {product.classLabels.join(", ")}
                </p>
              ) : (
                <p className="mt-1 text-xs" style={{ color: "var(--m-text-muted)" }}>
                  No classes selected for this product
                </p>
              )}
            </div>
          ))}
        </div>
      ) : detail.productsLabel ? (
        <p className="mt-2.5 line-clamp-2 text-xs" style={{ color: "var(--m-text-muted)" }}>
          Products: {detail.productsLabel}
        </p>
      ) : (
        <p className="mt-2.5 text-xs" style={{ color: "var(--m-text-muted)" }}>
          No products assigned yet
        </p>
      )}
    </div>
  );
}

export default function AdminTeachersMobile() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productCatalog, setProductCatalog] = useState<
    { code?: string; name?: string; structureType?: string }[]
  >([]);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);

    const [rows, workspace] = await Promise.all([
      fetchAdminTeachers(),
      fetchAdminProductWorkspace(),
    ]);
    setTeachers(rows);
    setProductCatalog(workspace?.products || []);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    const activeTeachers = teachers.filter((t) => t.isActive !== false);
    let withProducts = 0;
    let totalTeachingClasses = 0;

    for (const teacher of activeTeachers) {
      const detail = summarizeTeacherAssignments(teacher, productCatalog);
      if (detail.products.length > 0 || detail.productsLabel) withProducts += 1;
      totalTeachingClasses += detail.totalClasses;
    }

    return {
      assigned: activeTeachers.length,
      withProducts,
      totalTeachingClasses,
    };
  }, [productCatalog, teachers]);

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2"
          style={{ borderColor: "var(--m-border)", borderTopColor: "var(--m-accent)" }}
        />
      </div>
    );
  }

  return (
    <div className="vd-content scroll-pb-32 px-4 pb-32 pt-4 sm:px-6">
      <div className="mb-4">
        <h1 className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--m-text)" }}>
          Teachers
        </h1>
        <p className="mt-1 text-[13px] font-medium" style={{ color: "var(--m-text-muted)" }}>
          {summary.assigned} assigned · {summary.withProducts} with products ·{" "}
          {summary.totalTeachingClasses} classes teaching
        </p>
        <div className="mt-2 flex gap-2">
          <SummaryChip label="Assigned" value={summary.assigned} icon={Users} />
          <SummaryChip label="With products" value={summary.withProducts} icon={Layers} />
          <SummaryChip label="Classes" value={summary.totalTeachingClasses} icon={School} />
        </div>
      </div>

      <div className="space-y-2.5">
        {teachers.length === 0 ? (
          <div
            className="flex flex-col items-center gap-2 rounded-xl border p-6 text-center"
            style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
          >
            <Users className="h-6 w-6" style={{ color: "var(--m-text-muted)" }} />
            <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
              No teachers yet. Ask your platform administrator to add teacher accounts.
            </p>
          </div>
        ) : (
          teachers.map((teacher) => (
            <TeacherDetailCard key={teacher.id} teacher={teacher} productCatalog={productCatalog} />
          ))
        )}
      </div>

      {teachers.length > 0 ? (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            className="text-xs font-semibold"
            style={{ color: "var(--m-accent)" }}
          >
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
