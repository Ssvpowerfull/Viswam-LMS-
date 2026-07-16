import { useEffect, useMemo, useState } from 'react';
import { StreamingLearningPathsBrowse } from '@/components/super-admin/StreamingLearningPathsBrowse';
import { LearningPathItemActionsDialog } from '@/components/desktop/teacher/LearningPathItemActionsDialog';
import { isAbacusLearningPathRow, LMS_ABACUS_ASSIGNED_PRODUCT } from '@/lib/abacus-product';
import type { LearningPathContentRow } from '@/lib/learning-path-groups';
import type { Product } from '@/lib/products';
import { fetchStudentLearningPathRows } from '@/lib/student-learning-paths';
import { fetchTeacherLearningPathRows } from '@/lib/teacher-api';

type Role = 'student' | 'teacher';

function AbacusTeacherVideosBrowse() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<LearningPathContentRow[]>([]);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const products = useMemo<Product[]>(
    () => [{ code: LMS_ABACUS_ASSIGNED_PRODUCT.productCode, name: LMS_ABACUS_ASSIGNED_PRODUCT.productName }],
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const pathRows = await fetchTeacherLearningPathRows().catch(() => [] as LearningPathContentRow[]);
      if (cancelled) return;

      const abacusRows = pathRows.filter((row) => isAbacusLearningPathRow(row));

      setRows(abacusRows);
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <StreamingLearningPathsBrowse
        items={rows}
        products={products}
        drillDown="topic"
        mobileLayout
        keepEmptyProducts
        initialProductCode={LMS_ABACUS_ASSIGNED_PRODUCT.productCode}
        productsPanelTitle="Video Classes"
        productsPanelSubtitle="Topic folders, levels, and video materials"
        loading={loading}
        loadingLabel="Loading videos…"
        onOpen={(row) => setPreview(row)}
        pathsAudience="teacher"
      />
      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
      />
    </>
  );
}

function AbacusStudentVideosBrowse() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<LearningPathContentRow[]>([]);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const products = useMemo<Product[]>(
    () => [{ code: LMS_ABACUS_ASSIGNED_PRODUCT.productCode, name: LMS_ABACUS_ASSIGNED_PRODUCT.productName }],
    [],
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const pathRows = await fetchStudentLearningPathRows().catch(() => [] as LearningPathContentRow[]);
      if (cancelled) return;
      setRows(pathRows.filter((row) => isAbacusLearningPathRow(row)));
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <StreamingLearningPathsBrowse
        items={rows}
        products={products}
        drillDown="topic"
        mobileLayout
        keepEmptyProducts
        initialProductCode={LMS_ABACUS_ASSIGNED_PRODUCT.productCode}
        productsPanelTitle="Video Classes"
        productsPanelSubtitle="Topic folders, levels, and video materials"
        loading={loading}
        loadingLabel="Loading videos…"
        onOpen={(row) => setPreview(row)}
        pathsAudience="student"
      />
      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
      />
    </>
  );
}

export function AbacusVideosContent({ role }: { role: Role }) {
  if (role === 'teacher') return <AbacusTeacherVideosBrowse />;
  return <AbacusStudentVideosBrowse />;
}
