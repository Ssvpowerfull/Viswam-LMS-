import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  assignAbacusStudentsToTeacher,
  fetchAbacusTeacherStudents,
  type AbacusTeacherStudentCandidate,
} from '@/lib/abacus-api';
import { SA_BTN_PRIMARY } from '@/components/super-admin/premium';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Abacus teacher document id (not LMS Teacher id). */
  abacusTeacherId: string | null;
  teacherName?: string;
  teacherCeilingLabel?: string;
  onSaved?: () => void;
};

export function AbacusAssignStudentsDialog({
  open,
  onOpenChange,
  abacusTeacherId,
  teacherName,
  teacherCeilingLabel,
  onSaved,
}: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [candidates, setCandidates] = useState<AbacusTeacherStudentCandidate[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open || !abacusTeacherId) {
      setCandidates([]);
      setSelected(new Set());
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const rows = await fetchAbacusTeacherStudents(abacusTeacherId);
        if (cancelled) return;
        setCandidates(rows);
        setSelected(
          new Set(rows.filter((r) => r.assigned && r.eligible !== false).map((r) => r.id)),
        );
      } catch (e: unknown) {
        if (!cancelled) {
          toast({
            title: 'Could not load students',
            description: e instanceof Error ? e.message : 'Error',
            variant: 'destructive',
          });
          onOpenChange(false);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, abacusTeacherId, onOpenChange, toast]);

  const eligibleCount = candidates.filter((s) => s.eligible !== false).length;

  const toggle = (id: string, on: boolean, eligible: boolean) => {
    if (!eligible) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const save = async () => {
    if (!abacusTeacherId) return;
    setSaving(true);
    try {
      await assignAbacusStudentsToTeacher(abacusTeacherId, [...selected]);
      toast({
        title: 'Students assigned',
        description: `${selected.size} student${selected.size === 1 ? '' : 's'} linked${
          teacherName ? ` to ${teacherName}` : ''
        }.`,
      });
      onOpenChange(false);
      onSaved?.();
    } catch (e: unknown) {
      toast({
        title: 'Assign failed',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Assign Abacus students</DialogTitle>
          <DialogDescription>
            {teacherName
              ? `Select students for ${teacherName}${
                  teacherCeilingLabel ? ` (${teacherCeilingLabel})` : ''
                }. Only Abacus-enabled students at or below this ceiling can be assigned.`
              : 'Select Abacus-enabled students for this teacher.'}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading students…
            </div>
          ) : !candidates.length ? (
            <div className="space-y-2 py-6 text-center text-sm text-slate-600">
              <p className="font-medium text-slate-800">No Abacus students in this school yet</p>
              <p>
                The school roster may have LMS students, but they need{' '}
                <span className="font-semibold">Abacus portal</span> turned on.
              </p>
              <p className="text-xs text-slate-500">
                Students tab → Edit student → enable Abacus portal → pick category &amp; level at
                or below {teacherCeilingLabel || 'this teacher'} → Save.
              </p>
            </div>
          ) : (
            <>
              {eligibleCount === 0 ? (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {candidates.length} Abacus student{candidates.length === 1 ? '' : 's'} found, but
                  none are at or below {teacherCeilingLabel || 'this teacher’s level'}. Raise the
                  teacher ceiling or lower the student level to assign.
                </p>
              ) : null}
              {candidates.map((s) => {
                const eligible = s.eligible !== false;
                const checked = selected.has(s.id);
                const otherTeacher =
                  s.teacherId && !s.assigned && s.teacherName
                    ? ` · currently ${s.teacherName}`
                    : s.teacherId && !s.assigned
                      ? ' · assigned to another teacher'
                      : '';
                return (
                  <label
                    key={s.id}
                    className={`flex items-start gap-3 rounded-md px-2 py-2 ${
                      eligible ? 'cursor-pointer hover:bg-slate-50' : 'cursor-not-allowed opacity-60'
                    }`}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={!eligible}
                      onCheckedChange={(v) => toggle(s.id, v === true, eligible)}
                      className="mt-0.5"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900">{s.fullName}</span>
                      <span className="block text-xs text-slate-500">
                        {s.category} · {s.level}
                        {s.className ? ` · Class ${s.className}` : ''}
                        {otherTeacher}
                      </span>
                      {!eligible && s.ineligibleReason ? (
                        <span className="mt-0.5 block text-xs text-amber-700">{s.ineligibleReason}</span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            className={SA_BTN_PRIMARY}
            disabled={loading || saving || !abacusTeacherId}
            onClick={() => void save()}
          >
            {saving ? 'Saving…' : `Save (${selected.size})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
