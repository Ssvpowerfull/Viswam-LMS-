import { useEffect, useMemo, useState } from 'react';
import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { BookOpen, ChevronLeft, ChevronRight, Layers, PlayCircle } from 'lucide-react';
import { LearningPathItemActionsDialog } from '@/components/desktop/teacher/LearningPathItemActionsDialog';
import { fetchAbacusCatalog, sanitizeAbacusCatalog, type AbacusCategory } from '@/lib/abacus-api';
import { isAbacusLearningPathRow } from '@/lib/abacus-product';
import { groupAbacusVideos, type AbacusCategoryGroup } from '@/lib/abacus-video-groups';
import type { LearningPathContentRow } from '@/lib/learning-path-groups';
import { fetchStudentLearningPathRows } from '@/lib/student-learning-paths';
import { fetchAdminLearningPathRows, fetchTeacherLearningPathRows } from '@/lib/teacher-api';
import { cn } from '@/lib/utils';

type Role = 'student' | 'teacher' | 'admin';

function slotCountLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function GroupButtons({
  groups,
  onSelect,
  icon,
}: {
  groups: { key: string; label: string; subtitle: string }[];
  onSelect: (key: string) => void;
  icon: 'category' | 'level';
}) {
  if (!groups.length) {
    return <p className="streaming-empty">Nothing here yet.</p>;
  }
  const Icon = icon === 'category' ? Layers : BookOpen;
  return (
    <div className="space-y-2">
      {groups.map((group) => (
        <button
          key={group.key}
          type="button"
          className="streaming-mobile-topic-card w-full"
          onClick={() => onSelect(group.key)}
        >
          <span className="streaming-mobile-topic-icon">
            <Icon className="h-5 w-5 text-white" />
          </span>
          <span className="min-w-0 flex-1 text-left">
            <span className="streaming-card-title block">{group.label}</span>
            <span className="streaming-card-sub block">{group.subtitle}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--streaming-muted)]" />
        </button>
      ))}
    </div>
  );
}

function VideoList({
  rows,
  onOpen,
}: {
  rows: LearningPathContentRow[];
  onOpen: (row: LearningPathContentRow) => void;
}) {
  if (!rows.length) {
    return <p className="streaming-empty">No videos in this level yet.</p>;
  }
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <button
          key={row._id}
          type="button"
          className="streaming-item-card w-full text-left"
          onClick={() => onOpen(row)}
        >
          <span className="streaming-order-badge">#{index + 1}</span>
          <span className="streaming-item-icon">
            <PlayCircle className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="streaming-card-title streaming-item-title block">
              {row.title || 'Untitled'}
            </span>
            <span className="streaming-card-sub block">Video</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--streaming-muted)]" />
        </button>
      ))}
    </div>
  );
}

function AbacusVideosBrowse({ role }: { role: Role }) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<LearningPathContentRow[]>([]);
  const [catalog, setCatalog] = useState<AbacusCategory[]>([]);
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [levelKey, setLevelKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);

  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const [pathRes, catalogRes] = await Promise.allSettled([
        role === 'admin'
          ? fetchAdminLearningPathRows()
          : role === 'teacher'
            ? fetchTeacherLearningPathRows()
            : fetchStudentLearningPathRows(),
        fetchAbacusCatalog().then((items) => sanitizeAbacusCatalog(items)),
      ]);
      if (cancelled) return;
      setRows(pathRes.status === 'fulfilled' ? pathRes.value.filter((row) => isAbacusLearningPathRow(row)) : []);
      setCatalog(catalogRes.status === 'fulfilled' ? catalogRes.value : []);
      setLoadError(
        pathRes.status === 'rejected' || catalogRes.status === 'rejected'
          ? loadErrorMessage(pathRes.status === 'rejected' ? pathRes.reason : (catalogRes as PromiseRejectedResult).reason, 'Abacus videos')
          : '',
      );
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [role, reloadKey]);

  const groups = useMemo(() => groupAbacusVideos(rows, catalog), [rows, catalog]);
  const selectedCategory = groups.find((group) => group.key === categoryKey) ?? null;
  const selectedLevel = selectedCategory?.levels.find((level) => level.key === levelKey) ?? null;

  const openCategory = (key: string) => {
    setCategoryKey(key);
    setLevelKey(null);
  };

  if (loading) {
    return <p className="streaming-empty">Loading videos…</p>;
  }

  if (selectedCategory && selectedLevel) {
    return (
      <>
        <AbacusLevelVideos
          category={selectedCategory}
          levelLabel={selectedLevel.label}
          rows={selectedLevel.items}
          onBack={() => setLevelKey(null)}
          onOpen={setPreview}
        />
        <LearningPathItemActionsDialog row={preview} open={!!preview} onClose={() => setPreview(null)} ottAudience={role} />
      </>
    );
  }

  if (selectedCategory) {
    return (
      <>
        <div className="streaming-detail-screen">
          <button type="button" className="streaming-back mb-4" onClick={() => setCategoryKey(null)}>
            <ChevronLeft className="h-4 w-4" />
            Categories
          </button>
          <div className="mb-4 space-y-1">
            <h2 className="streaming-page-title">{selectedCategory.label}</h2>
            <p className="streaming-page-sub">
              {slotCountLabel(selectedCategory.levels.length, 'level')} ·{' '}
              {slotCountLabel(selectedCategory.videoCount, 'video')}
            </p>
          </div>
          <GroupButtons
            icon="level"
            onSelect={setLevelKey}
            groups={selectedCategory.levels.map((level) => ({
              key: level.key,
              label: level.label,
              subtitle: slotCountLabel(level.items.length, 'video'),
            }))}
          />
        </div>
        <LearningPathItemActionsDialog row={preview} open={!!preview} onClose={() => setPreview(null)} ottAudience={role} />
      </>
    );
  }

  return (
    <>
      <div className="streaming-detail-screen">
        <div className="mb-4 space-y-1">
          <h2 className="streaming-page-title">Video Classes</h2>
          <p className="streaming-page-sub">
            {groups.length
              ? `${slotCountLabel(groups.length, 'category')} · ${slotCountLabel(rows.length, 'video')}`
              : 'Practice category, then level'}
          </p>
        </div>
        {loadError ? (
          <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
        ) : groups.length === 0 ? (
          <p className="streaming-empty">No videos for Abacus yet.</p>
        ) : (
          <GroupButtons
            icon="category"
            onSelect={openCategory}
            groups={groups.map((group) => ({
              key: group.key,
              label: group.label,
              subtitle: `${slotCountLabel(group.levels.length, 'level')} · ${slotCountLabel(group.videoCount, 'video')}`,
            }))}
          />
        )}
      </div>
      <LearningPathItemActionsDialog row={preview} open={!!preview} onClose={() => setPreview(null)} ottAudience={role} />
    </>
  );
}

function AbacusLevelVideos({
  category,
  levelLabel,
  rows,
  onBack,
  onOpen,
}: {
  category: AbacusCategoryGroup<LearningPathContentRow>;
  levelLabel: string;
  rows: LearningPathContentRow[];
  onBack: () => void;
  onOpen: (row: LearningPathContentRow) => void;
}) {
  return (
    <div className={cn('streaming-detail-screen')}>
      <button type="button" className="streaming-back mb-4" onClick={onBack}>
        <ChevronLeft className="h-4 w-4" />
        {category.label}
      </button>
      <div className="mb-4 space-y-1">
        <h2 className="streaming-page-title">{levelLabel}</h2>
        <p className="streaming-page-sub">
          {slotCountLabel(rows.length, 'video')} · {category.label}
        </p>
      </div>
      <VideoList rows={rows} onOpen={onOpen} />
    </div>
  );
}

export function AbacusVideosContent({ role }: { role: Role }) {
  return (
    <div className="viswam-streaming-scope my-programs-desktop-browse w-full">
      <AbacusVideosBrowse role={role} />
    </div>
  );
}
