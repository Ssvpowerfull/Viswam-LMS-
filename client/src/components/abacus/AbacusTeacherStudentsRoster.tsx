import { useEffect, useMemo, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatAbacusPracticeMode, formatAbacusResultMeta } from '@/lib/abacus-practice-labels';
import type { AbacusPortalProfile } from '@/lib/abacus-api';

type StudentRow = NonNullable<AbacusPortalProfile['students']>[number];

type Props = {
  students: StudentRow[];
  isSchoolLogin?: boolean;
  emptyHint?: string;
  /** Show a report clipboard icon on each student row. */
  showReportIcon?: boolean;
  /** On reports page, auto-open first student who has results. */
  defaultExpandFirstWithResults?: boolean;
};

function formatLatest(student: StudentRow) {
  const p = student.practice;
  if (!p || p.latestScore == null || p.latestTotal == null) return 'No attempts yet';
  const when = p.latestAt ? new Date(p.latestAt).toLocaleDateString() : '';
  return `${p.latestScore}/${p.latestTotal}${p.latestMode ? ` · ${formatAbacusPracticeMode(p.latestMode)}` : ''}${when ? ` · ${when}` : ''}`;
}

export function AbacusTeacherStudentsRoster({
  students,
  isSchoolLogin = false,
  emptyHint = 'Ask school admin to assign Abacus students to you (Teachers → Students).',
  showReportIcon = true,
  defaultExpandFirstWithResults = false,
}: Props) {
  const sorted = useMemo(
    () =>
      [...students].sort((a, b) => {
        if (a.assigned !== b.assigned) return a.assigned ? -1 : 1;
        return (a.fullName || '').localeCompare(b.fullName || '');
      }),
    [students],
  );

  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!defaultExpandFirstWithResults || expandedId) return;
    const first = sorted.find((s) => (s.practice?.results?.length || 0) > 0);
    if (first) setExpandedId(first.id);
  }, [defaultExpandFirstWithResults, sorted, expandedId]);

  if (!sorted.length) {
    return (
      <Card
        className="border-dashed"
        style={{
          borderColor: 'var(--m-border)',
          background: 'var(--m-surface)',
          color: 'var(--m-text)',
        }}
      >
        <CardContent className="py-12 text-center">
          <p className="font-medium" style={{ color: 'var(--m-text)' }}>
            No students yet
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--m-text-muted)' }}>
            {emptyHint}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {sorted.map((student) => {
        const open = expandedId === student.id;
        const practice = student.practice;
        const results = practice?.results || [];
        return (
          <div
            key={student.id}
            className="rounded-xl border p-4 shadow-sm"
            style={{
              borderColor: 'var(--m-border)',
              background: 'var(--m-surface)',
              color: 'var(--m-text)',
            }}
          >
            <div className="flex items-start gap-3">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => setExpandedId(open ? null : student.id)}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold" style={{ color: 'var(--m-text)' }}>
                      {student.fullName}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--m-text-muted)' }}>
                      {student.username || student.email}
                      {student.className ? ` · Class ${student.className}` : ''}
                    </p>
                    <p className="mt-1 text-xs font-medium" style={{ color: 'var(--m-text-secondary)' }}>
                      {student.category} · {student.level}
                    </p>
                    <p className="mt-1 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                      {practice?.totalAttempts ?? 0} attempts · avg {practice?.avgScore ?? 0}% ·{' '}
                      {formatLatest(student)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {!isSchoolLogin ? (
                      <Badge
                        className="border-0 hover:opacity-90"
                        style={{
                          background: 'var(--m-stat-emerald-bg)',
                          color: 'var(--m-stat-emerald)',
                        }}
                      >
                        Assigned
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </button>
              {showReportIcon ? (
                <button
                  type="button"
                  title={open ? 'Hide report' : 'View report'}
                  aria-label={open ? `Hide report for ${student.fullName}` : `View report for ${student.fullName}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-opacity hover:opacity-90"
                  style={{
                    borderColor: open ? 'var(--m-accent)' : 'var(--m-border)',
                    background: 'var(--m-accent-muted)',
                    color: 'var(--m-accent)',
                  }}
                  onClick={() => setExpandedId(open ? null : student.id)}
                >
                  <ClipboardList className="h-5 w-5" />
                </button>
              ) : null}
            </div>

            {open ? (
              <div
                className="mt-4 border-t pt-3"
                style={{ borderColor: 'var(--m-border)' }}
              >
                <p
                  className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide"
                  style={{ color: 'var(--m-text-muted)' }}
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  Practice & assessment report
                </p>
                {!results.length ? (
                  <p className="text-sm" style={{ color: 'var(--m-text-muted)' }}>
                    No practice results yet for this student.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {results.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg border px-3 py-2"
                        style={{
                          borderColor: 'var(--m-border)',
                          background: 'var(--m-surface-elevated)',
                        }}
                      >
                        <p className="text-sm font-bold" style={{ color: 'var(--m-text)' }}>
                          {r.score} / {r.total}
                        </p>
                        <p className="text-xs" style={{ color: 'var(--m-text-secondary)' }}>
                          {formatAbacusPracticeMode(r.mode)} ·{' '}
                          {formatAbacusResultMeta(r.category, r.level_name)}
                        </p>
                        <p className="text-[11px]" style={{ color: 'var(--m-text-muted)' }}>
                          {new Date(r.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
