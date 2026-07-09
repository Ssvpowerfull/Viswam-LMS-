import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLocation, useSearch } from "wouter";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { showTeacherLmsAbacusFeatures } from "@/lib/product-access";
import { isAbacusProductRef, withLmsAbacusAssignedProducts } from "@/lib/abacus-product";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import type { Product } from "@/lib/products";
import {
  fetchTeacherDashboard,
  fetchTeacherLearningPaths,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import {
  StreamingLearningPathsBrowse,
} from "@/components/super-admin/StreamingLearningPathsBrowse";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";

const CACHE_KEY = "teacher-my-classes";

export default function TeacherLearningPathsStreaming({
  productScope: productScopeProp,
}: {
  productScope: TeacherProductScope | null;
}) {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const cachedRows = readUiCache<LearningPathContentRow[]>(CACHE_KEY);
  const [loading, setLoading] = useState(() => !cachedRows?.length);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(productScopeProp);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  useEffect(() => {
    setProductScope(productScopeProp);
  }, [productScopeProp]);

  useEffect(() => {
    if (productScopeProp) return;
    let cancelled = false;
    void fetchTeacherDashboard().then((data) => {
      if (!cancelled && data?.productScope) {
        setProductScope(data.productScope as TeacherProductScope);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [productScopeProp]);

  useEffect(() => {
    void fetchAuthUser();
    let cancelled = false;
    const load = async () => {
      const subjects = await fetchTeacherLearningPaths().catch(() => []);
      if (cancelled) return;
      const flat: LearningPathContentRow[] = [];
      for (const subj of subjects) {
        for (const it of subj.vishwamEduContent || []) {
          flat.push({
            _id: String(it._id),
            title: it.title,
            type: it.contentType,
            fileUrl: it.fileUrl,
            classNumber: it.classNumber || subj.classNumber,
            productCode: it.productCode || subj.productCode,
            contentChannel: it.contentChannel,
            chapter: (it as { chapter?: string }).chapter,
            module: (it as { module?: string }).module,
            catalogOrder: (it as { catalogOrder?: number }).catalogOrder,
            createdAt: (it as { createdAt?: string }).createdAt,
            subject: { name: subj.name },
          });
        }
      }
      setRows(flat);
      writeUiCache(CACHE_KEY, flat);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const portalUser = getUser();
  const showAbacusProgram = showTeacherLmsAbacusFeatures(portalUser);

  const products = useMemo<Product[]>(() => {
    const base = (productScope?.products || []).map(
      (p) => ({ code: p.productCode, name: p.productName }) as Product,
    );
    const assigned = withLmsAbacusAssignedProducts(
      base.map((p) => ({
        productCode: p.code,
        productName: p.name,
      })),
      showAbacusProgram,
    );
    return assigned.map((p) => ({ code: p.productCode, name: p.productName }) as Product);
  }, [productScope, showAbacusProgram]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2 className="h-9 w-9 animate-spin" style={{ color: "var(--m-accent)" }} />
        <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading {MY_PROGRAMS_LABEL.toLowerCase()}…
        </p>
      </div>
    );
  }

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      <StreamingLearningPathsBrowse
        className="min-h-[calc(100dvh-7.5rem)]"
        items={rows}
        products={products}
        drillDown="class"
        mobileLayout
        keepEmptyProducts={products.length > 0}
        initialProductCode={initialProductCode}
        productsPanelTitle={MY_PROGRAMS_LABEL}
        productsPanelSubtitle="Choose a program, then pick a class"
        onSelectProduct={(code) => {
          if (!isAbacusProductRef(code)) return false;
          openLicensedProgram("teacher", code, setLocation);
          return true;
        }}
        onOpen={(row) => setPreview(row)}
      />

      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
      />
    </div>
  );
}
