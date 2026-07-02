import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { showTeacherLmsAbacusFeatures } from "@/lib/product-access";
import { LmsAbacusAboutCard } from "@/components/abacus/LmsAbacusAboutCard";
import type { Product } from "@/lib/products";
import {
  fetchTeacherLearningPaths,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import {
  StreamingLearningPathsBrowse,
} from "@/components/super-admin/StreamingLearningPathsBrowse";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";

const CACHE_KEY = "teacher-my-classes";

export default function TeacherLearningPathsStreaming({
  productScope,
}: {
  productScope: TeacherProductScope | null;
}) {
  const cachedRows = readUiCache<LearningPathContentRow[]>(CACHE_KEY);
  const [loading, setLoading] = useState(() => !cachedRows?.length);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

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

  const products = useMemo<Product[]>(
    () =>
      (productScope?.products || []).map(
        (p) => ({ code: p.productCode, name: p.productName }) as Product,
      ),
    [productScope],
  );

  const showLmsAbacusAbout = showTeacherLmsAbacusFeatures(getUser());

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24">
        <Loader2 className="h-9 w-9 animate-spin" style={{ color: "var(--m-accent)" }} />
        <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading my classes…
        </p>
      </div>
    );
  }

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      {showLmsAbacusAbout ? <LmsAbacusAboutCard /> : null}
      <StreamingLearningPathsBrowse
        className="min-h-[calc(100dvh-7.5rem)]"
        items={rows}
        products={products}
        drillDown="class"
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
