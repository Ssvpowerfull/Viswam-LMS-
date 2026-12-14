import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Layers, PersonStanding, School, Users } from "lucide-react";
import { fetchAdminProductWorkspace } from "@/lib/products";
import {
  fetchAdminTeachers,
  summarizeTeacherAssignments,
  type AdminTeacherRow,
} from "@/lib/admin-teachers";
import {
  VdPage,
  VdPageHeader,
  VdSurface,
  VdLoading,
  VdEmptyState,
  VdButton,
} from "@/components/desktop/ui/premium";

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
    <VdSurface padding={false} className="flex flex-1 flex-col items-center gap-0.5 px-1.5 py-2.5">
      <Icon className="h-3.5 w-3.5" style={{ color: "var(--m-accent)" }} />
      <span className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
        {value}
      </span>
      <span className="text-center text-[10px] font-semibold" style={{ color: "var(--m-text-muted)" }}>
        {label}
      </span>
    </VdSurface>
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
    <VdSurface padding={false} className="rounded-[14px] p-3.5">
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
    </VdSurface>
  );
}

export default function AdminTeachersMobile() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productCatalog, setProductCatalog] = useState<
    { code?: string; name?: string; structureType?: string }[]
  >([]);

  const [loadError, setLoadError] = useState("");
  // a failed first load must not show 0 teachers; after a failed refresh the last good counts stay
  const countsUnknown = Boolean(loadError) && teachers.length === 0;
  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);

    setLoadError("");
    const [rows, workspace] = await Promise.allSettled([
      fetchAdminTeachers(),
      fetchAdminProductWorkspace(),
    ]);
    if (rows.status === "fulfilled") setTeachers(rows.value);
    else setLoadError(loadErrorMessage(rows.reason, "teachers"));
    // null workspace = failed read; keep the current product names rather than blanking them
    if (workspace.status === "fulfilled" && workspace.value) setProductCatalog(workspace.value.products || []);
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
    return <VdLoading />;
  }

  return (
    <VdPage className="pt-4">
      <VdPageHeader
        title="Teachers"
        subtitle={
          countsUnknown
            ? "Teacher counts unavailable"
            : `${summary.assigned} assigned · ${summary.withProducts} with products · ${summary.totalTeachingClasses} classes teaching`
        }
        size="md"
      />
      {countsUnknown ? null : (
      <div className="mb-4 flex gap-2">
        <SummaryChip label="Assigned" value={summary.assigned} icon={Users} />
        <SummaryChip label="With products" value={summary.withProducts} icon={Layers} />
        <SummaryChip label="Classes" value={summary.totalTeachingClasses} icon={School} />
      </div>
      )}

      <div className="space-y-2.5">
        {loadError ? (
          <LoadError message={loadError} onRetry={() => void load(true)} />
        ) : teachers.length === 0 ? (
          <VdEmptyState
            icon={Users}
            message="No teachers yet. Ask your platform administrator to add teacher accounts."
          />
        ) : (
          teachers.map((teacher) => (
            <TeacherDetailCard key={teacher.id} teacher={teacher} productCatalog={productCatalog} />
          ))
        )}
      </div>

      {teachers.length > 0 ? (
        <div className="mt-4 flex justify-center">
          <VdButton
            label={refreshing ? "Refreshing…" : "Refresh"}
            variant="ghost"
            onClick={() => void load(true)}
            disabled={refreshing}
            className="!w-auto text-xs"
          />
        </div>
      ) : null}
    </VdPage>
  );
}
