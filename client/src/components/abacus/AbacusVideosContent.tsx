import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useLocation } from 'wouter';
import { StreamingLearningPathsBrowse } from '@/components/super-admin/StreamingLearningPathsBrowse';
import { LearningPathItemActionsDialog } from '@/components/desktop/teacher/LearningPathItemActionsDialog';
import { isAbacusProductRef, isAbacusLearningPathRow, LMS_ABACUS_ASSIGNED_PRODUCT } from '@/lib/abacus-product';
import type { LearningPathContentRow } from '@/lib/learning-path-groups';
import type { Product } from '@/lib/products';
import { fetchDashboardBootstrap } from '@/lib/dashboard-bootstrap';
import { API_BASE_URL } from '@/lib/api-config';
import {
  fetchTeacherLearningPathRows,
} from '@/lib/teacher-api';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
} from '@/lib/learning-path-content';
import { cn } from '@/lib/utils';

type Role = 'student' | 'teacher';

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('authToken');
  return {
    Authorization: `Bearer ${token || ''}`,
    'Content-Type': 'application/json',
  };
}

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
        drillDown="class"
        mobileLayout
        keepEmptyProducts
        initialProductCode={LMS_ABACUS_ASSIGNED_PRODUCT.productCode}
        productsPanelTitle="Videos"
        productsPanelSubtitle="Levels, lessons, and video materials"
        loading={loading}
        loadingLabel="Loading videos…"
        onOpen={(row) => setPreview(row)}
      />
      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
      />
    </>
  );
}

function studentRowLabel(row: LearningPathContentRow): string {
  const item = normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
  if (isOttVideoContent(item) || isLearningPathVideoContent(item)) return 'Video · tap to play';
  if (isDocumentContent(item)) return 'Document · tap to open';
  return row.type || 'Content';
}

function AbacusStudentVideosBrowse() {
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<LearningPathContentRow[]>([]);
  const [subjectName, setSubjectName] = useState('Abacus');
  const [subjectId, setSubjectId] = useState('');
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const bootstrap = await fetchDashboardBootstrap().catch(() => null);
      const subjects = bootstrap?.subjects || [];
      const abacusSubject = subjects.find((s) => isAbacusProductRef(s.name));
      const id = String(abacusSubject?.id || abacusSubject?._id || '').trim();

      if (!id) {
        if (!cancelled) {
          setRows([]);
          setLoading(false);
        }
        return;
      }

      if (!cancelled) {
        setSubjectId(id);
        if (abacusSubject?.name) setSubjectName(abacusSubject.name);
      }

      const res = await fetch(
        `${API_BASE_URL}/api/student/vishwam-edu-content?subject=${encodeURIComponent(id)}&channel=learning_path`,
        { headers: authHeaders() },
      );
      if (cancelled) return;

      const json = await res.json().catch(() => ({}));
      const data = Array.isArray(json.data) ? json.data : [];
      setRows(
        data.map((row: Record<string, unknown>) => ({
          _id: String(row._id || row.id),
          title: String(row.title || 'Untitled'),
          type: String(row.type || row.contentType || ''),
          fileUrl: row.fileUrl as string | undefined,
          fileUrls: row.fileUrls as string[] | undefined,
          contentChannel: row.contentChannel as string | undefined,
          subject: { name: abacusSubject?.name || 'Abacus' },
        })),
      );
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading videos…
      </div>
    );
  }

  if (!rows.length) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl border border-dashed border-slate-200 bg-white/80 px-4 py-10 text-center text-sm text-slate-500">
          No videos or lessons for {subjectName} yet. Check back after your teacher publishes content.
        </p>
        {subjectId ? (
          <button
            type="button"
            className="text-sm font-semibold text-emerald-700"
            onClick={() => setLocation(`/subject/${encodeURIComponent(subjectId)}`)}
          >
            Open {subjectName} subject
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <p className="mb-3 text-sm text-slate-600">
        {rows.length} item{rows.length === 1 ? '' : 's'} in {subjectName}
      </p>
      <div className="space-y-2">
        {rows.map((row) => (
          <button
            key={row._id}
            type="button"
            className={cn(
              'block w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left shadow-sm transition-colors hover:border-indigo-200 hover:bg-slate-50/80',
            )}
            onClick={() => setPreview(row)}
          >
            <p className="font-semibold text-slate-900">{row.title || 'Untitled'}</p>
            <p className="mt-0.5 text-sm text-slate-500">{studentRowLabel(row)}</p>
          </button>
        ))}
      </div>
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
