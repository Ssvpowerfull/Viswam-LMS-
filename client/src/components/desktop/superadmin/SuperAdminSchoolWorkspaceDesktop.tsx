import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import {
  GraduationCap,
  Users,
  UserPlus,
  Pencil,
  KeyRound,
  Trash2,
  Layers,
  Loader2,
  Minus,
  Plus,
  School,
  Barcode,
  Search,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  SuperAdminBackBar,
  SaButton,
  SaField,
  SaPageHeader,
  SaPanel,
  SaSegmentTabs,
  SaStatCard,
} from '@/components/desktop/superadmin/ui';
import {
  TeacherProductAssignmentEditor,
  teacherAssignmentToApi,
  teacherRowsFromApi,
  type TeacherProductRow,
} from '@/components/admin/TeacherProductAssignmentEditor';
import { AbacusAccessPanel } from '@/components/admin/AbacusAccessPanel';
import { AbacusAssignStudentsDialog } from '@/components/admin/AbacusAssignStudentsDialog';
import { AbacusCategoryLevelFields } from '@/components/admin/AbacusCategoryLevelFields';
import {
  fetchSchoolClasses,
  fetchSchoolLicenseAssignments,
  fetchSchoolStudents,
  fetchSchoolTeachers,
  fetchSchoolWorkspaceDetail,
  deleteSchoolAdmin,
  deleteSchoolStudent,
  deleteSchoolTeacher,
  createSchoolStudent,
  updateSchoolStudent,
  createSchoolTeacher,
  updateSchoolTeacher,
  resetSchoolStudentPassword,
  resetSchoolTeacherPassword,
  saveTeacherProductAssignments,
  type SchoolClassRow,
  type SchoolStudent,
  type SchoolTeacher,
} from '@/lib/school-workspace-api';
import {
  fetchAdminProductWorkspace,
  fetchProducts,
  fetchClassCapacity,
  productLabel,
  classLicensedInAssignment,
  type Product,
  type SchoolProductAssignment,
} from '@/lib/products';
import {
  downloadGeneratedStudentsCsv,
  generateStudentLogins,
  type GenerationMode,
} from '@/lib/student-generate';
import {
  downloadStudentCsvTemplate,
  STUDENT_CSV_HEADERS,
  uploadStudentsCsv,
} from '@/lib/student-csv';
import {
  downloadTeacherCsvTemplate,
  TEACHER_CSV_HEADERS,
  uploadTeachersCsv,
} from '@/lib/teacher-csv';
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  fetchAbacusStudents,
  fetchAbacusTeachers,
  matchAbacusTeacherByLmsLogin,
  normalizeAbacusLoginId,
} from '@/lib/abacus-api';
import type { AbacusCategory } from '@/lib/abacus-types';
import { useToast } from '@/hooks/use-toast';

type TabId = 'classes' | 'students' | 'teachers';

function matchAbacusPersonByLmsLogin<T extends { username?: string; email?: string }>(
  rows: T[],
  lms: { username?: string; email?: string },
): T | null {
  const keys = new Set(
    [lms.username, lms.email]
      .map((v) => normalizeAbacusLoginId(String(v || '')))
      .filter(Boolean),
  );
  if (!keys.size) return null;
  return (
    rows.find((row) => {
      const u = normalizeAbacusLoginId(String(row.username || ''));
      const e = normalizeAbacusLoginId(String(row.email || ''));
      return (u && keys.has(u)) || (e && keys.has(e));
    }) || null
  );
}

function productLabelsForClassNumber(
  classNumber: string | undefined,
  assignments: SchoolProductAssignment[],
  products: Product[],
): string[] {
  if (!classNumber) return [];
  return [
    ...new Set(
      assignments
        .filter((a) => classLicensedInAssignment(a, classNumber))
        .map((a) => productLabel(a.productCode, products)),
    ),
  ];
}

function schoolHasAbacusProduct(codes: string[]) {
  return codes.some((c) => /abacus/i.test(c));
}

function SaSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  emptyText,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  emptyText?: string;
}) {
  const usable = options.filter((o) => String(o.value || '').trim());
  const selectedLabel = usable.find((o) => o.value === value)?.label;

  if (usable.length === 0) {
    return (
      <div className="mb-3">
        <label
          className="mb-1 block text-[11px] font-bold uppercase tracking-wide"
          style={{ color: 'var(--m-text-muted)' }}
        >
          {label}
        </label>
        <p className="rounded-xl border px-3 py-2.5 text-sm" style={{ borderColor: 'var(--m-border)', color: 'var(--m-danger)' }}>
          {emptyText || 'No options available.'}
        </p>
      </div>
    );
  }

  // Radix Select (portaled) — native <select> breaks inside Electron dialogs that use CSS transforms.
  return (
    <div className="mb-3">
      <label
        className="mb-1 block text-[11px] font-bold uppercase tracking-wide"
        style={{ color: 'var(--m-text-muted)' }}
      >
        {label}
      </label>
      <Select value={value || undefined} onValueChange={onChange}>
        <SelectTrigger
          className="h-auto min-h-[42px] w-full rounded-xl border px-3 py-2.5 text-sm font-semibold shadow-none focus:ring-0 focus:ring-offset-0"
          style={{
            background: 'var(--m-bg)',
            borderColor: 'var(--m-border)',
            color: 'var(--m-text)',
          }}
          aria-label={label}
        >
          <SelectValue placeholder={placeholder || 'Select…'}>
            {selectedLabel || placeholder || 'Select…'}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          className="z-[200] max-h-60 border-[var(--m-border)] bg-[var(--m-surface)] text-[var(--m-text)] shadow-lg"
          position="popper"
        >
          {usable.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              className="cursor-pointer text-[var(--m-text)] focus:bg-[var(--m-primary)] focus:text-white data-[highlighted]:bg-[var(--m-primary)] data-[highlighted]:text-white"
            >
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function RowCard({
  title,
  meta,
  extra,
  actions,
}: {
  title: string;
  meta?: string;
  extra?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div
      className="mb-2 rounded-2xl border p-4"
      style={{ background: 'var(--m-surface)', borderColor: 'var(--m-border)' }}
    >
      <div className="font-bold text-[15px]" style={{ color: 'var(--m-text)' }}>
        {title}
      </div>
      {meta ? (
        <div className="mt-1 whitespace-pre-line text-xs" style={{ color: 'var(--m-text-muted)' }}>
          {meta}
        </div>
      ) : null}
      {extra}
      {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

function ActionBtn({
  label,
  icon: Icon,
  onClick,
  danger,
  accent,
}: {
  label: string;
  icon: typeof Pencil;
  onClick: () => void;
  danger?: boolean;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold"
      style={{
        borderColor: danger
          ? 'rgba(192,57,43,0.35)'
          : accent
            ? 'rgba(0,168,107,0.35)'
            : 'rgba(0,51,102,0.25)',
        background: danger
          ? 'rgba(192,57,43,0.08)'
          : accent
            ? 'rgba(0,168,107,0.08)'
            : 'rgba(0,51,102,0.06)',
        color: danger ? '#C0392B' : accent ? '#1E7B52' : 'var(--m-text)',
      }}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

function StatusMessage({ text }: { text: string }) {
  if (!text) return null;
  const isError = /fail|error|enable|invalid|required/i.test(text);
  return (
    <div
      className="mb-3 rounded-xl border px-3 py-2 text-sm"
      style={{
        borderColor: isError ? 'rgba(192,57,43,0.35)' : 'rgba(0,168,107,0.35)',
        background: isError ? 'rgba(192,57,43,0.08)' : 'rgba(0,168,107,0.08)',
        color: isError ? '#C0392B' : '#1E7B52',
      }}
    >
      {text}
    </div>
  );
}

type Props = { schoolAdminId: string };

export default function SuperAdminSchoolWorkspaceDesktop({ schoolAdminId }: Props) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [tab, setTab] = useState<TabId>('classes');
  const [bootLoading, setBootLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [profile, setProfile] = useState<{
    schoolName?: string;
    name?: string;
    username?: string;
    email?: string;
    schoolCode?: string;
    status?: string;
  } | null>(null);
  const [stats, setStats] = useState<{ students: number; teachers: number } | null>(null);
  const [classes, setClasses] = useState<SchoolClassRow[]>([]);
  const [students, setStudents] = useState<SchoolStudent[]>([]);
  const [teachers, setTeachers] = useState<SchoolTeacher[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [schoolAssignments, setSchoolAssignments] = useState<SchoolProductAssignment[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteSchool, setConfirmDeleteSchool] = useState(false);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<SchoolStudent | null>(null);
  const [deleteTeacherTarget, setDeleteTeacherTarget] = useState<SchoolTeacher | null>(null);
  const [genClassNumber, setGenClassNumber] = useState('');
  const [genMode, setGenMode] = useState<GenerationMode>('count');
  const [genCount, setGenCount] = useState('15');
  const [genAbacusCategory, setGenAbacusCategory] = useState('');
  const [genAbacusLevel, setGenAbacusLevel] = useState('');
  const [genCapacityRemaining, setGenCapacityRemaining] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [showBulkStudentUpload, setShowBulkStudentUpload] = useState(false);
  const [showBulkTeacherUpload, setShowBulkTeacherUpload] = useState(false);
  const studentCsvRef = useRef<HTMLInputElement>(null);
  const teacherCsvRef = useRef<HTMLInputElement>(null);
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [editStudent, setEditStudent] = useState<SchoolStudent | null>(null);
  const [addTeacherOpen, setAddTeacherOpen] = useState(false);
  const [editTeacher, setEditTeacher] = useState<SchoolTeacher | null>(null);
  const [resetTarget, setResetTarget] = useState<
    { kind: 'student' | 'teacher'; id: string; name: string } | null
  >(null);
  const [assignTeacher, setAssignTeacher] = useState<SchoolTeacher | null>(null);
  const [assignRows, setAssignRows] = useState<TeacherProductRow[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [abacusCatalog, setAbacusCatalog] = useState<AbacusCategory[]>([]);
  const [abacusDefaults, setAbacusDefaults] = useState({ category: '', level: '' });
  const [abacusSchoolId, setAbacusSchoolId] = useState('');
  const [abacusStudentsOpen, setAbacusStudentsOpen] = useState(false);
  const [abacusStudentsTeacherId, setAbacusStudentsTeacherId] = useState<string | null>(null);
  const [abacusStudentsTeacherName, setAbacusStudentsTeacherName] = useState('');
  const [abacusStudentsCeiling, setAbacusStudentsCeiling] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [teacherSearchQuery, setTeacherSearchQuery] = useState('');

  const schoolHasAbacus = schoolHasAbacusProduct(schoolAssignments.map((a) => a.productCode));

  const filteredTeachers = useMemo(() => {
    const q = teacherSearchQuery.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter((teacher) => {
      const productText = (teacher.productAssignments || [])
        .map((row) => {
          const label = productLabel(row.productCode, products);
          return `${row.productCode} ${label}`;
        })
        .join(' ');
      return (
        (teacher.fullName || '').toLowerCase().includes(q) ||
        (teacher.username || '').toLowerCase().includes(q) ||
        (teacher.email || '').toLowerCase().includes(q) ||
        (teacher.phone || '').toLowerCase().includes(q) ||
        (teacher.department || '').toLowerCase().includes(q) ||
        productText.toLowerCase().includes(q)
      );
    });
  }, [teachers, teacherSearchQuery, products]);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      const silent = opts?.silent === true;
      if (silent) setRefreshing(true);
      else setBootLoading(true);
      setLoadError('');
      try {
        const [detail, classRows, studentRows, teacherRows, workspace, catalog, linkedAbacus] =
          await Promise.all([
            fetchSchoolWorkspaceDetail(schoolAdminId),
            fetchSchoolClasses(schoolAdminId),
            fetchSchoolStudents(schoolAdminId),
            fetchSchoolTeachers(schoolAdminId),
            fetchAdminProductWorkspace(schoolAdminId, { force: true }),
            fetchProducts(),
            fetchAbacusSchoolByLmsAdmin(schoolAdminId).catch(() => null),
          ]);
        if (detail.profile) setProfile(detail.profile);
        setStats(detail.stats);
        if (!detail.stats) setLoadError("Could not load this school's details.");
        setClasses(classRows);
        setStudents(studentRows);
        setTeachers(teacherRows);
        const licenses =
          workspace?.admin?.productAssignments?.length
            ? workspace.admin.productAssignments
            : await fetchSchoolLicenseAssignments(schoolAdminId);
        const productCatalog = workspace?.products?.length ? workspace.products : catalog;
        if (productCatalog.length) setProducts(productCatalog);
        let nextAssignments: SchoolProductAssignment[] =
          licenses.length ? licenses : detail.productAssignments || [];
        // Last resort: school has catalog products but empty assignment rows.
        if (!nextAssignments.length && productCatalog.length) {
          nextAssignments = productCatalog
            .map((p) => String(p.code || '').trim())
            .filter(Boolean)
            .map((productCode) => ({
              productCode,
              classesFrom: '1',
              classesTo: '12',
              maxStrength: 30,
            }));
        }
        setSchoolAssignments(nextAssignments);
        setAbacusDefaults({
          category: linkedAbacus?.category || '',
          level: linkedAbacus?.level || '',
        });
        setGenAbacusCategory((prev) => prev || linkedAbacus?.category || '');
        setGenAbacusLevel((prev) => prev || linkedAbacus?.level || '');
        setAbacusSchoolId(linkedAbacus?.id || '');
      } catch (err) {
        // keep whatever was already on screen; show the failure instead of empty lists
        setLoadError(loadErrorMessage(err, 'this school'));
      } finally {
        setBootLoading(false);
        setRefreshing(false);
      }
    },
    [schoolAdminId],
  );

  useEffect(() => {
    void load();
    fetchAbacusCatalog()
      .then(setAbacusCatalog)
      .catch(() => setAbacusCatalog([]));
  }, [load]);

  const genClassNumberOptions = useMemo(() => {
    const nums = [...new Set(classes.map((c) => String(c.classNumber || '').trim()).filter(Boolean))];
    return nums
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((num) => ({ value: num, label: `Class ${num}` }));
  }, [classes]);

  const genClassId = useMemo(() => {
    if (!genClassNumber) return '';
    const match = classes.find((c) => String(c.classNumber || '').trim() === genClassNumber);
    return match?.id || '';
  }, [classes, genClassNumber]);

  useEffect(() => {
    if (genClassNumberOptions.length === 0) return;
    if (!genClassNumber || !genClassNumberOptions.some((o) => o.value === genClassNumber)) {
      setGenClassNumber(genClassNumberOptions[0].value);
    }
  }, [genClassNumberOptions, genClassNumber]);

  useEffect(() => {
    if (!genClassId || !schoolAdminId) {
      setGenCapacityRemaining(null);
      return;
    }
    const classRow = classes.find((c) => c.id === genClassId);
    const productCode =
      classRow?.productCode ||
      schoolAssignments[0]?.productCode ||
      products[0]?.code ||
      '';
    if (!productCode) return;
    void fetchClassCapacity(genClassId, productCode, schoolAdminId).then((cap) => {
      setGenCapacityRemaining(cap?.remaining ?? null);
    });
  }, [genClassId, schoolAdminId, classes, schoolAssignments, products]);

  const schoolTitle = profile?.schoolName || profile?.name || 'School workspace';

  const runQuickGenerate = async () => {
    if (!genClassId) {
      setMsg('Select a class first.');
      return;
    }
    if (schoolHasAbacus && (!genAbacusCategory || !genAbacusLevel)) {
      setMsg('Select Abacus category and level for generated students.');
      return;
    }
    const countNum = Math.max(1, parseInt(genCount, 10) || 1);
    setGenerating(true);
    setMsg('');
    try {
      const res = await generateStudentLogins({
        schoolAdminId,
        classId: genClassId,
        generationMode: genMode,
        count: genMode === 'count' ? countNum : undefined,
        ...(schoolHasAbacus
          ? {
              abacusEnabled: true,
              category: genAbacusCategory,
              level: genAbacusLevel,
            }
          : {}),
      });
      if (!res.ok || !res.data?.csv) throw new Error(res.message || 'Generation failed');
      downloadGeneratedStudentsCsv(res.data.csv);
      await load({ silent: true });
      setMsg(`${res.data.count} student account(s) generated. CSV downloaded.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const executeDeleteSchool = async () => {
    setConfirmDeleteSchool(false);
    setDeleting(true);
    setMsg('');
    try {
      const res = await deleteSchoolAdmin(schoolAdminId);
      if (!res.ok) throw new Error(res.message || 'Delete failed');
      setLocation('/super-admin/dashboard?sa_view=admins');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
      setDeleting(false);
    }
  };

  const executeDeleteStudent = async () => {
    if (!deleteStudentTarget) return;
    const name = deleteStudentTarget.name || deleteStudentTarget.fullName || 'Student';
    setDeleteStudentTarget(null);
    setSaving(true);
    try {
      const res = await deleteSchoolStudent(schoolAdminId, deleteStudentTarget.id);
      if (!res.ok) throw new Error(res.message || 'Delete failed');
      await load({ silent: true });
      setMsg(`${name} deleted`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteTeacher = async () => {
    if (!deleteTeacherTarget) return;
    const name = deleteTeacherTarget.fullName || 'Teacher';
    setDeleteTeacherTarget(null);
    setSaving(true);
    try {
      const res = await deleteSchoolTeacher(schoolAdminId, deleteTeacherTarget.id);
      if (!res.ok) throw new Error(res.message || 'Delete failed');
      await load({ silent: true });
      setMsg(`${name} deleted`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const openAssign = (teacher: SchoolTeacher) => {
    setAssignTeacher(teacher);
    setAssignRows(teacherRowsFromApi(teacher.productAssignments, schoolAssignments, products));
    setAssignOpen(true);
    setMsg('');
  };

  const openAbacusStudents = async (teacher: SchoolTeacher) => {
    if (!abacusSchoolId) {
      toast({
        title: 'Abacus profile missing',
        description: 'Create the school Abacus profile first (category & level).',
        variant: 'destructive',
      });
      return;
    }
    try {
      const abacusTeachers = await fetchAbacusTeachers(abacusSchoolId);
      const match = matchAbacusTeacherByLmsLogin(abacusTeachers, teacher);
      if (!match) {
        toast({
          title: 'No Abacus teacher profile',
          description:
            'Enable Abacus on this teacher (Edit → Abacus portal) and save, then try again.',
          variant: 'destructive',
        });
        return;
      }
      setAbacusStudentsTeacherId(match.id);
      setAbacusStudentsTeacherName(match.fullName || teacher.fullName);
      setAbacusStudentsCeiling(`${match.category} · ${match.level}`);
      setAbacusStudentsOpen(true);
    } catch (e: unknown) {
      toast({
        title: 'Could not open students',
        description: e instanceof Error ? e.message : 'Error',
        variant: 'destructive',
      });
    }
  };

  const saveAssign = async () => {
    if (!assignTeacher) return;
    const payload = assignRows
      .map(teacherAssignmentToApi)
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (!payload.length) {
      setMsg('Enable at least one class/level and pick subjects or categories.');
      return;
    }
    setSaving(true);
    const res = await saveTeacherProductAssignments(schoolAdminId, assignTeacher.id, payload);
    setSaving(false);
    if (!res.ok) {
      setMsg(res.message || 'Save failed');
      return;
    }
    setAssignOpen(false);
    setAssignTeacher(null);
    await load({ silent: true });
    setMsg('Products assigned');
  };

  if (bootLoading) {
    return (
      <div className="vd-content flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: 'var(--m-accent)' }} />
        <p className="text-sm" style={{ color: 'var(--m-text-muted)' }}>
          Opening school workspace…
        </p>
      </div>
    );
  }

  return (
    <div className="vd-content mx-auto w-full max-w-[720px] px-4 pb-24 pt-2">
      <SuperAdminBackBar
        label="Schools"
        onBack={() => setLocation('/super-admin/dashboard?sa_view=admins')}
      />

      {refreshing ? (
        <p className="mb-2 text-center text-xs" style={{ color: 'var(--m-text-muted)' }}>
          Refreshing…
        </p>
      ) : null}

      <SaPageHeader
        title={schoolTitle}
        subtitle="Classes, students, teachers, and product assignments — same as mobile."
        badge={profile?.status || 'Active'}
      />

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <SaStatCard label="Students" value={stats?.students ?? "—"} icon={Users} accent="emerald" />
        <SaStatCard label="Teachers" value={stats?.teachers ?? "—"} icon={School} accent="sky" />
        {profile?.schoolCode ? (
          <SaStatCard
            label="Code"
            value={profile.schoolCode}
            icon={Barcode}
            accent="navy"
            valueSingleLine
          />
        ) : null}
      </div>

      {loadError ? (
        <LoadError className="mb-4" message={loadError} onRetry={() => void load()} />
      ) : null}

      {profile?.username || profile?.email ? (
        <p className="mb-3 text-xs" style={{ color: 'var(--m-text-muted)' }}>
          Admin login · {profile.username || profile.email}
        </p>
      ) : null}

      <SaButton
        label={deleting ? 'Deleting…' : 'Delete school'}
        variant="danger"
        disabled={deleting}
        onClick={() => setConfirmDeleteSchool(true)}
      />

      <StatusMessage text={msg} />

      <SaSegmentTabs
        tabs={[
          { id: 'classes' as const, label: 'Classes', icon: GraduationCap },
          { id: 'students' as const, label: 'Students', icon: Users },
          { id: 'teachers' as const, label: 'Teachers', icon: UserPlus },
        ]}
        active={tab}
        onChange={setTab}
      />

      {tab === 'classes' ? (
        <SaPanel title="Classes">
          {schoolAssignments.length > 0 ? (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {schoolAssignments.map((row) => (
                <span
                  key={row.productCode}
                  className="rounded-full px-2.5 py-1 text-[11px] font-bold text-white"
                  style={{ background: 'var(--m-primary)' }}
                >
                  {productLabel(row.productCode, products)}
                  {row.classLicenses?.length
                    ? ` · ${row.classLicenses.length} slots`
                    : row.classesFrom && row.classesTo
                      ? ` · ${row.classesFrom}–${row.classesTo}`
                      : ''}
                </span>
              ))}
            </div>
          ) : null}
          {classes.length === 0 ? (
            loadError ? null : <p className="py-6 text-center text-sm" style={{ color: 'var(--m-text-muted)' }}>
              No classes yet.
            </p>
          ) : (
            classes.map((c) => {
              const productNames = productLabelsForClassNumber(
                c.classNumber,
                schoolAssignments,
                products,
              );
              const productLine =
                productNames.length > 0
                  ? productNames.join(', ')
                  : c.productCode
                    ? productLabel(c.productCode, products)
                    : '—';
              return (
                <RowCard
                  key={c.id}
                  title={c.name || `Class ${c.classNumber}${c.section || ''}`}
                  meta={`Product${productNames.length === 1 ? '' : 's'}: ${productLine} · ${c.studentCount ?? 0} students`}
                  extra={
                    c.subject ? (
                      <div className="mt-1 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                        {c.subject}
                      </div>
                    ) : null
                  }
                  actions={undefined}
                />
              );
            })
          )}
        </SaPanel>
      ) : null}

      {tab === 'students' ? (
        <>
          <SaPanel
            title="Quick Student Login Generator"
            subtitle="Generate logins instantly — no CSV upload needed"
          >
            <p className="mb-3 text-xs leading-relaxed" style={{ color: 'var(--m-text-muted)' }}>
              Pick the class number from the dropdown, then generate. Usernames use the school
              prefix and class number (e.g. VIS100001). Credentials download as CSV automatically.
            </p>
            {genClassNumberOptions.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--m-text-muted)' }}>
                Create a class first (Classes tab).
              </p>
            ) : (
              <>
                <SaSelect
                  label="Class"
                  value={genClassNumber || genClassNumberOptions[0]?.value || ''}
                  onChange={setGenClassNumber}
                  options={genClassNumberOptions}
                />
                <SaSelect
                  label="Generation mode"
                  value={genMode}
                  onChange={(v) => setGenMode(v as GenerationMode)}
                  options={[
                    { value: 'count', label: 'Generate by count' },
                    { value: 'section', label: 'Generate by section' },
                    { value: 'entire_class', label: 'Generate entire class' },
                  ]}
                />
              </>
            )}
            {genMode === 'count' ? (
              <>
                <p
                  className="mb-2 text-xs font-bold"
                  style={{ color: 'var(--m-text)' }}
                >
                  Number of students
                </p>
                <div className="mb-3 flex items-center gap-4">
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center rounded-full border text-lg font-bold"
                    style={{ borderColor: 'var(--m-border)', color: 'var(--m-text)' }}
                    onClick={() =>
                      setGenCount(String(Math.max(1, (parseInt(genCount, 10) || 1) - 1)))
                    }
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[2rem] text-center text-lg font-bold">{genCount}</span>
                  <button
                    type="button"
                    className="flex h-9 w-9 items-center justify-center rounded-full border text-lg font-bold"
                    style={{ borderColor: 'var(--m-border)', color: 'var(--m-text)' }}
                    onClick={() => setGenCount(String((parseInt(genCount, 10) || 1) + 1))}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : (
              <p className="mb-3 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                {genCapacityRemaining != null
                  ? `${genCapacityRemaining} remaining licensed slot(s) for this class`
                  : 'Select a class to see capacity'}
              </p>
            )}
            {genCapacityRemaining != null ? (
              <p className="mb-3 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                Licensed capacity: {genCapacityRemaining} slot(s) left
              </p>
            ) : null}
            {schoolHasAbacus ? (
              <div className="mb-3 space-y-2">
                <p className="text-xs font-bold" style={{ color: 'var(--m-text)' }}>
                  Abacus level for all generated students
                </p>
                <AbacusCategoryLevelFields
                  catalog={abacusCatalog}
                  category={genAbacusCategory}
                  level={genAbacusLevel}
                  onCategoryChange={setGenAbacusCategory}
                  onLevelChange={setGenAbacusLevel}
                  levelLabel="Level (ceiling)"
                />
              </div>
            ) : null}
            <SaButton
              label={generating ? 'Generating…' : 'Generate Student Logins'}
              loading={generating}
              disabled={
                !genClassId ||
                generating ||
                (schoolHasAbacus && (!genAbacusCategory || !genAbacusLevel))
              }
              onClick={() => void runQuickGenerate()}
            />
          </SaPanel>

          <SaPanel title="Students" subtitle="Add students with class and login — same as web">
            {!showBulkStudentUpload ? (
              <div className="mb-2 flex flex-col gap-2 sm:flex-row">
                <SaButton label="+ Add Student" onClick={() => setAddStudentOpen(true)} />
                <SaButton
                  label="Bulk CSV upload"
                  variant="outline"
                  onClick={() => setShowBulkStudentUpload(true)}
                />
              </div>
            ) : (
              <>
                <p className="mb-2 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                  Download the template, fill one row per student, then upload the file here.
                </p>
                <pre
                  className="mb-3 overflow-x-auto rounded-lg border p-2 text-[10px]"
                  style={{ borderColor: 'var(--m-border)', color: 'var(--m-text-muted)' }}
                >
                  {STUDENT_CSV_HEADERS}
                </pre>
                <SaButton label="Download template" variant="outline" onClick={downloadStudentCsvTemplate} />
                <SaButton
                  label="Choose CSV / Excel file"
                  loading={saving}
                  onClick={() => studentCsvRef.current?.click()}
                />
                <input
                  ref={studentCsvRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setSaving(true);
                    try {
                      const res = await uploadStudentsCsv(file, schoolAdminId);
                      await load({ silent: true });
                      const errCount = res.data?.errors?.length || 0;
                      const created = res.data?.createdUsers?.length ?? 0;
                      setMsg(
                        `Imported ${created} student(s)${errCount ? ` · ${errCount} row error(s)` : ''}`,
                      );
                      if (!errCount || created > 0) setShowBulkStudentUpload(false);
                    } catch (err) {
                      setMsg(err instanceof Error ? err.message : 'CSV upload failed');
                    } finally {
                      setSaving(false);
                      e.target.value = '';
                    }
                  }}
                />
                <SaButton
                  label="Cancel"
                  variant="outline"
                  onClick={() => setShowBulkStudentUpload(false)}
                />
              </>
            )}
            {students.length === 0 ? (
              loadError ? null : <p className="py-6 text-center text-sm" style={{ color: 'var(--m-text-muted)' }}>
                No students yet. Add manually or upload CSV.
              </p>
            ) : (
              students.map((s) => (
                <RowCard
                  key={s.id}
                  title={s.name || s.fullName || 'Student'}
                  meta={`${s.username || s.email || '—'}\nClass ${s.classNumber || '—'} · ${s.isActive === false ? 'Inactive' : 'Active'}`}
                  actions={
                    <>
                      <ActionBtn
                        label="Edit / Products"
                        icon={Pencil}
                        onClick={() => setEditStudent(s)}
                      />
                      <ActionBtn
                        label="Reset"
                        icon={KeyRound}
                        onClick={() =>
                          setResetTarget({
                            kind: 'student',
                            id: s.id,
                            name: s.name || s.fullName || 'Student',
                          })
                        }
                      />
                      <ActionBtn
                        label="Delete"
                        icon={Trash2}
                        danger
                        onClick={() => setDeleteStudentTarget(s)}
                      />
                    </>
                  }
                />
              ))
            )}
          </SaPanel>
        </>
      ) : null}

      {tab === 'teachers' ? (
        <SaPanel
          title={
            teacherSearchQuery.trim()
              ? `Teachers (${filteredTeachers.length} of ${teachers.length})`
              : 'Teachers'
          }
          subtitle="Add teachers with product assignments — same flow as web"
        >
          {!showBulkTeacherUpload ? (
            <div className="mb-2 flex flex-col gap-2 sm:flex-row">
              <SaButton label="+ Add Teacher" onClick={() => setAddTeacherOpen(true)} />
              <SaButton
                label="Bulk CSV upload"
                variant="outline"
                onClick={() => setShowBulkTeacherUpload(true)}
              />
            </div>
          ) : (
            <>
              <p className="mb-2 text-xs" style={{ color: 'var(--m-text-muted)' }}>
                Download the template, fill one row per teacher, then upload the file here.
              </p>
              <pre
                className="mb-3 overflow-x-auto rounded-lg border p-2 text-[10px]"
                style={{ borderColor: 'var(--m-border)', color: 'var(--m-text-muted)' }}
              >
                {TEACHER_CSV_HEADERS}
              </pre>
              <SaButton label="Download template" variant="outline" onClick={downloadTeacherCsvTemplate} />
              <SaButton
                label="Choose CSV / Excel file"
                loading={saving}
                onClick={() => teacherCsvRef.current?.click()}
              />
              <input
                ref={teacherCsvRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setSaving(true);
                  try {
                    const res = await uploadTeachersCsv(file, schoolAdminId);
                    await load({ silent: true });
                    const errCount = res.data?.errors?.length || 0;
                    const created = res.data?.createdTeachers?.length ?? 0;
                    setMsg(
                      `Imported ${created} teacher(s)${errCount ? ` · ${errCount} row error(s)` : ''}`,
                    );
                    if (!errCount || created > 0) setShowBulkTeacherUpload(false);
                  } catch (err) {
                    setMsg(err instanceof Error ? err.message : 'CSV upload failed');
                  } finally {
                    setSaving(false);
                    e.target.value = '';
                  }
                }}
              />
              <SaButton
                label="Cancel"
                variant="outline"
                onClick={() => setShowBulkTeacherUpload(false)}
              />
            </>
          )}
          {teachers.length > 0 ? (
            <div className="relative mb-3">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                style={{ color: 'var(--m-text-muted)' }}
              />
              <input
                value={teacherSearchQuery}
                onChange={(e) => setTeacherSearchQuery(e.target.value)}
                placeholder="Search by name, username, email, or product"
                className="w-full rounded-2xl border py-3 pl-9 pr-10 text-sm outline-none"
                style={{
                  background: 'var(--m-surface)',
                  borderColor: 'var(--m-border)',
                  color: 'var(--m-text)',
                }}
              />
              {teacherSearchQuery ? (
                <button
                  type="button"
                  onClick={() => setTeacherSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" style={{ color: 'var(--m-text-muted)' }} />
                </button>
              ) : null}
            </div>
          ) : null}
          {teachers.length === 0 ? (
            loadError ? null : <p className="py-6 text-center text-sm" style={{ color: 'var(--m-text-muted)' }}>
              No teachers yet. Add manually or upload CSV.
            </p>
          ) : filteredTeachers.length === 0 ? (
            <p className="py-6 text-center text-sm" style={{ color: 'var(--m-text-muted)' }}>
              No teachers match your search.
            </p>
          ) : (
            filteredTeachers.map((t) => (
              <RowCard
                key={t.id}
                title={t.fullName}
                meta={t.username || t.email || '—'}
                extra={
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(t.productAssignments || []).map((row) => (
                      <span
                        key={row.productCode}
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                        style={{ background: 'var(--m-primary)' }}
                      >
                        {productLabel(row.productCode, products)}
                        {row.classLicenses?.length ? ` · ${row.classLicenses.length} slots` : ''}
                      </span>
                    ))}
                  </div>
                }
                actions={
                  <>
                    <ActionBtn label="Edit" icon={Pencil} onClick={() => setEditTeacher(t)} />
                    <ActionBtn
                      label="Reset"
                      icon={KeyRound}
                      onClick={() =>
                        setResetTarget({ kind: 'teacher', id: t.id, name: t.fullName })
                      }
                    />
                    <ActionBtn
                      label="Products"
                      icon={Layers}
                      accent
                      onClick={() => openAssign(t)}
                    />
                    {schoolHasAbacus ? (
                      <ActionBtn
                        label="Students"
                        icon={Users}
                        accent
                        onClick={() => void openAbacusStudents(t)}
                      />
                    ) : null}
                    <ActionBtn
                      label="Delete"
                      icon={Trash2}
                      danger
                      onClick={() => setDeleteTeacherTarget(t)}
                    />
                  </>
                }
              />
            ))
          )}
        </SaPanel>
      ) : null}

      {/* Add student — opens user-management patterns via navigation fallback: use simple dialog */}
      <StudentFormDialog
        open={addStudentOpen}
        title="Add New Student"
        schoolAdminId={schoolAdminId}
        classes={classes}
        schoolAssignments={schoolAssignments}
        products={products}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId}
        onClose={() => setAddStudentOpen(false)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Student added successfully.');
        }}
      />

      <StudentFormDialog
        open={!!editStudent}
        title="Edit Student"
        schoolAdminId={schoolAdminId}
        classes={classes}
        schoolAssignments={schoolAssignments}
        products={products}
        student={editStudent}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId}
        onClose={() => setEditStudent(null)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Student updated');
        }}
      />

      <TeacherFormDialog
        open={addTeacherOpen}
        title="Add Teacher"
        schoolAdminId={schoolAdminId}
        schoolAssignments={schoolAssignments}
        products={products}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId}
        onClose={() => setAddTeacherOpen(false)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Teacher added — classes are ready for students.');
        }}
      />

      <TeacherFormDialog
        open={!!editTeacher}
        title="Edit Teacher"
        schoolAdminId={schoolAdminId}
        schoolAssignments={schoolAssignments}
        products={products}
        teacher={editTeacher}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId}
        onClose={() => setEditTeacher(null)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Teacher updated');
        }}
      />

      <Dialog open={!!resetTarget} onOpenChange={() => setResetTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Reset {resetTarget?.kind === 'teacher' ? 'teacher' : 'student'} password
            </DialogTitle>
            <DialogDescription>{resetTarget?.name}</DialogDescription>
          </DialogHeader>
          <SaField label="New password *" value={resetPassword} onChange={setResetPassword} />
          <DialogFooter className="gap-2 sm:gap-0">
            <SaButton label="Cancel" variant="outline" onClick={() => setResetTarget(null)} />
            <SaButton
              label="Reset password"
              loading={saving}
              onClick={async () => {
                if (!resetTarget || resetPassword.trim().length < 6) {
                  setMsg('Password must be at least 6 characters.');
                  return;
                }
                setSaving(true);
                const res =
                  resetTarget.kind === 'teacher'
                    ? await resetSchoolTeacherPassword(
                        schoolAdminId,
                        resetTarget.id,
                        resetPassword.trim(),
                      )
                    : await resetSchoolStudentPassword(
                        schoolAdminId,
                        resetTarget.id,
                        resetPassword.trim(),
                      );
                setSaving(false);
                if (res.ok) {
                  setResetTarget(null);
                  setResetPassword('');
                  setMsg('Password reset successfully');
                } else {
                  setMsg(res.message || 'Could not reset password');
                }
              }}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Assign products</DialogTitle>
            <DialogDescription>{assignTeacher?.fullName}</DialogDescription>
          </DialogHeader>
          <TeacherProductAssignmentEditor
            rows={assignRows}
            onChange={setAssignRows}
            schoolAssignments={schoolAssignments}
            catalogProducts={products}
          />
          <DialogFooter className="gap-2">
            <SaButton label="Cancel" variant="outline" onClick={() => setAssignOpen(false)} />
            <SaButton label="Save assignments" loading={saving} onClick={() => void saveAssign()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AbacusAssignStudentsDialog
        open={abacusStudentsOpen}
        onOpenChange={(next) => {
          setAbacusStudentsOpen(next);
          if (!next) {
            setAbacusStudentsTeacherId(null);
            setAbacusStudentsTeacherName('');
            setAbacusStudentsCeiling('');
          }
        }}
        abacusTeacherId={abacusStudentsTeacherId}
        teacherName={abacusStudentsTeacherName}
        teacherCeilingLabel={abacusStudentsCeiling || undefined}
      />

      <Dialog open={confirmDeleteSchool} onOpenChange={setConfirmDeleteSchool}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete school?</DialogTitle>
            <DialogDescription>
              Remove {schoolTitle} and all associated data? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <SaButton label="Cancel" variant="outline" onClick={() => setConfirmDeleteSchool(false)} />
            <SaButton label="Delete" variant="danger" onClick={() => void executeDeleteSchool()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteStudentTarget} onOpenChange={() => setDeleteStudentTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete student?</DialogTitle>
            <DialogDescription>
              Remove{' '}
              {deleteStudentTarget?.name || deleteStudentTarget?.fullName || 'this student'}? This
              cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <SaButton label="Cancel" variant="outline" onClick={() => setDeleteStudentTarget(null)} />
            <SaButton label="Delete" variant="danger" onClick={() => void executeDeleteStudent()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTeacherTarget} onOpenChange={() => setDeleteTeacherTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete teacher?</DialogTitle>
            <DialogDescription>
              Remove {deleteTeacherTarget?.fullName || 'this teacher'}? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <SaButton label="Cancel" variant="outline" onClick={() => setDeleteTeacherTarget(null)} />
            <SaButton label="Delete" variant="danger" onClick={() => void executeDeleteTeacher()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StudentFormDialog({
  open,
  title,
  schoolAdminId,
  classes,
  schoolAssignments,
  products,
  student,
  schoolHasAbacus,
  abacusCatalog,
  abacusDefaults,
  abacusSchoolId,
  onClose,
  onSaved,
}: {
  open: boolean;
  title: string;
  schoolAdminId: string;
  classes: SchoolClassRow[];
  schoolAssignments: SchoolProductAssignment[];
  products: Product[];
  student?: SchoolStudent | null;
  schoolHasAbacus: boolean;
  abacusCatalog: AbacusCategory[];
  abacusDefaults: { category: string; level: string };
  abacusSchoolId?: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const isEdit = !!student;
  const [studentProductRows, setStudentProductRows] = useState<TeacherProductRow[]>([]);
  // Prefer book products when the school has them; Abacus-only schools fall back to Abacus.
  const enrollmentAssignments = useMemo(() => {
    const withCode = schoolAssignments.filter((r) => String(r.productCode || '').trim());
    const books = withCode.filter((r) => !/abacus/i.test(String(r.productCode || '')));
    return books.length ? books : withCode;
  }, [schoolAssignments]);
  const classOptions = useMemo(() => {
    const seen = new Set<string>();
    return classes
      .filter((c) => {
        const n = String(c.classNumber || '').trim();
        if (!n || seen.has(n)) return false;
        seen.add(n);
        return true;
      })
      .map((c) => ({ value: String(c.classNumber), label: `Class ${c.classNumber}` }));
  }, [classes]);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [classNumber, setClassNumber] = useState('');
  const [productCode, setProductCode] = useState('');
  const [abacusEnabled, setAbacusEnabled] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');
  const [abacusProfileReady, setAbacusProfileReady] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const productOptions = useMemo(() => {
    const forClass = classNumber
      ? enrollmentAssignments.filter((r) => classLicensedInAssignment(r, classNumber))
      : enrollmentAssignments;
    const rows = forClass.length ? forClass : enrollmentAssignments;
    const seen = new Set<string>();
    return rows
      .filter((r) => {
        const code = String(r.productCode || '').trim();
        if (!code || seen.has(code.toUpperCase())) return false;
        seen.add(code.toUpperCase());
        return true;
      })
      .map((r) => ({
        value: r.productCode,
        label: productLabel(r.productCode, products),
      }));
  }, [enrollmentAssignments, classNumber, products]);

  // Only reset when the dialog opens or the student being edited changes.
  // Do not depend on derived arrays/objects — new refs each render wipe typed input.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErr('');
    setPassword('');
    if (student) {
      const saved = student.studentProductAssignments ?? (student.licensedProductCode ? [{ productCode: student.licensedProductCode, classLicenses: [{ classNumber: student.classNumber || '', subjects: [] }] }] : []);
      setStudentProductRows(teacherRowsFromApi(saved, schoolAssignments, products));
      setFullName(student.name || student.fullName || '');
      setUsername(student.username || '');
      setEmail(student.email || '');
      setPhone(student.phone || '');
      setClassNumber(student.classNumber || '');
      setProductCode(enrollmentAssignments[0]?.productCode || '');
      setAbacusEnabled(false);
      setAbacusCategory(abacusDefaults.category);
      setAbacusLevel(abacusDefaults.level);
      const shouldLoadAbacus = !!(schoolHasAbacus && abacusSchoolId && student.username);
      setAbacusProfileReady(!shouldLoadAbacus);
      if (shouldLoadAbacus) {
        void fetchAbacusStudents(abacusSchoolId)
          .then((rows) => {
            if (cancelled) return;
            const match = matchAbacusPersonByLmsLogin(rows, student);
            if (match) {
              setAbacusEnabled(true);
              setAbacusCategory(match.category || abacusDefaults.category);
              setAbacusLevel(match.level || abacusDefaults.level);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setAbacusProfileReady(true);
          });
      }
    } else {
      setFullName('');
      setUsername('');
      setEmail('');
      setPhone('');
      setClassNumber(classOptions[0]?.value || '');
      setStudentProductRows(teacherRowsFromApi(undefined, schoolAssignments, products));
      setProductCode(enrollmentAssignments[0]?.productCode || '');
      setAbacusEnabled(false);
      setAbacusCategory(abacusDefaults.category);
      setAbacusLevel(abacusDefaults.level);
      setAbacusProfileReady(true);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: init on open/student only
  }, [open, student?.id]);

  // Keep product in sync when class changes (licensed products can differ by class).
  useEffect(() => {
    if (!open || !classNumber) return;
    const licensed = enrollmentAssignments.filter((r) =>
      classLicensedInAssignment(r, classNumber),
    );
    const pool = licensed.length ? licensed : enrollmentAssignments;
    if (!pool.length) {
      setProductCode('');
      return;
    }
    if (!pool.some((r) => r.productCode === productCode)) {
      setProductCode(pool[0].productCode);
    }
  }, [open, classNumber, enrollmentAssignments, productCode]);

  const submit = async () => {
    if (!fullName.trim() || (!isEdit && !username.trim()) || !classNumber.trim()) {
      setErr('Name, username, and class are required.');
      return;
    }
    if (!isEdit && (!password.trim() || password.length < 6)) {
      setErr('Password is required (minimum 6 characters).');
      return;
    }
    const productAssignments = studentProductRows.map(teacherAssignmentToApi).filter((r): r is NonNullable<typeof r> => !!r);
    if (!isEdit && !productAssignments.length) {
      setErr('Assign at least one product with a class/level.');
      return;
    }
    if (schoolHasAbacus && !abacusProfileReady) {
      setErr('Still loading Abacus access — wait a moment and try again.');
      return;
    }
    if (schoolHasAbacus && abacusEnabled && (!abacusCategory || !abacusLevel)) {
      setErr('Select Abacus category and level when Abacus access is on.');
      return;
    }
    setSaving(true);
    const payload: Record<string, unknown> = {
      fullName: fullName.trim(),
      classNumber: classNumber.trim(),
      phone: phone.trim(),
      productCode: productAssignments.find((r) => r.classLicenses.some((s) => s.classNumber === classNumber.trim()))?.productCode || productAssignments[0]?.productCode,
      productAssignments,
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(schoolHasAbacus
        ? {
            abacusEnabled,
            ...(abacusEnabled ? { category: abacusCategory, level: abacusLevel } : {}),
          }
        : {}),
    };
    if (!isEdit) {
      payload.username = username.trim();
      payload.password = password;
      payload.section = 'A';
    } else if (password.trim()) {
      payload.password = password;
    }
    const res = isEdit
      ? await updateSchoolStudent(schoolAdminId, student!.id, payload)
      : await createSchoolStudent(schoolAdminId, payload);
    setSaving(false);
    if (!res.ok) {
      setErr(res.message || 'Save failed');
      return;
    }
    onClose();
    await onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {err ? <StatusMessage text={err} /> : null}
        <SaField label="Full name *" value={fullName} onChange={setFullName} />
        {!isEdit ? (
          <SaField label="Username (login) *" value={username} onChange={setUsername} />
        ) : null}
        <SaField label="Contact email (optional)" value={email} onChange={setEmail} />
        <SaField label="Phone (optional)" value={phone} onChange={setPhone} />
        <SaSelect
          label="Class *"
          value={classNumber}
          onChange={setClassNumber}
          options={classOptions.length ? classOptions : [{ value: '', label: 'No classes' }]}
          emptyText="No classes yet. Add classes first."
        />
        <p className="text-sm text-slate-600">Assign products, classes/levels, and subjects/categories. This student can access only these assignments. Remove all assignments to revoke product access.</p>
        <TeacherProductAssignmentEditor rows={studentProductRows} onChange={setStudentProductRows} schoolAssignments={schoolAssignments} catalogProducts={products} />
        {!isEdit || password ? (
          <SaField
            label={isEdit ? 'New password (optional)' : 'Password *'}
            value={password}
            onChange={setPassword}
            type="password"
          />
        ) : (
          <SaButton label="Set new password" variant="outline" onClick={() => setPassword(' ')} />
        )}
        {schoolHasAbacus ? (
          <AbacusAccessPanel
            enabled={abacusEnabled}
            onEnabledChange={setAbacusEnabled}
            catalog={abacusCatalog}
            category={abacusCategory}
            level={abacusLevel}
            onCategoryChange={setAbacusCategory}
            onLevelChange={setAbacusLevel}
          />
        ) : null}
        <DialogFooter className="gap-2">
          <SaButton label="Cancel" variant="outline" onClick={onClose} />
          <SaButton label={isEdit ? 'Save' : 'Add Student'} loading={saving} onClick={() => void submit()} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TeacherFormDialog({
  open,
  title,
  schoolAdminId,
  schoolAssignments,
  products,
  teacher,
  schoolHasAbacus,
  abacusCatalog,
  abacusDefaults,
  abacusSchoolId,
  onClose,
  onSaved,
}: {
  open: boolean;
  title: string;
  schoolAdminId: string;
  schoolAssignments: SchoolProductAssignment[];
  products: Product[];
  teacher?: SchoolTeacher | null;
  schoolHasAbacus: boolean;
  abacusCatalog: AbacusCategory[];
  abacusDefaults: { category: string; level: string };
  abacusSchoolId?: string;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const isEdit = !!teacher;
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [assignRows, setAssignRows] = useState<TeacherProductRow[]>([]);
  const [abacusEnabled, setAbacusEnabled] = useState(false);
  const [abacusCategory, setAbacusCategory] = useState('');
  const [abacusLevel, setAbacusLevel] = useState('');
  const [abacusProfileReady, setAbacusProfileReady] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  // Only reset when the dialog opens or the teacher being edited changes.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErr('');
    setPassword('');
    if (teacher) {
      setFullName(teacher.fullName);
      setUsername(teacher.username || '');
      setEmail(teacher.email || '');
      setPhone(teacher.phone || '');
      setDepartment(teacher.department || '');
      setQualifications(teacher.qualifications || '');
      setAssignRows(teacherRowsFromApi(teacher.productAssignments, schoolAssignments, products));
      setAbacusEnabled(false);
      setAbacusCategory(abacusDefaults.category);
      setAbacusLevel(abacusDefaults.level);
      const shouldLoadAbacus = !!(schoolHasAbacus && abacusSchoolId && teacher.username);
      setAbacusProfileReady(!shouldLoadAbacus);
      if (shouldLoadAbacus) {
        void fetchAbacusTeachers(abacusSchoolId)
          .then((rows) => {
            if (cancelled) return;
            const match =
              matchAbacusTeacherByLmsLogin(rows, teacher) ||
              matchAbacusPersonByLmsLogin(rows, teacher);
            if (match) {
              setAbacusEnabled(true);
              setAbacusCategory(match.category || abacusDefaults.category);
              setAbacusLevel(match.level || abacusDefaults.level);
            }
          })
          .catch(() => {})
          .finally(() => {
            if (!cancelled) setAbacusProfileReady(true);
          });
      }
    } else {
      setFullName('');
      setUsername('');
      setEmail('');
      setPhone('');
      setDepartment(products[0]?.name || 'General');
      setQualifications('');
      setAssignRows(
        teacherRowsFromApi(undefined, schoolAssignments, products),
      );
      setAbacusEnabled(false);
      setAbacusCategory(abacusDefaults.category);
      setAbacusLevel(abacusDefaults.level);
      setAbacusProfileReady(true);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: init on open/teacher only
  }, [open, teacher?.id]);

  const submit = async () => {
    if (!fullName.trim() || (!isEdit && !username.trim())) {
      setErr('Name and username are required.');
      return;
    }
    if (!isEdit && (!password.trim() || password.length < 6)) {
      setErr('Password is required (minimum 6 characters).');
      return;
    }
    const productAssignments = assignRows
      .map(teacherAssignmentToApi)
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (!isEdit && !productAssignments.length) {
      setErr('Assign at least one product with classes.');
      return;
    }
    if (schoolHasAbacus && !abacusProfileReady) {
      setErr('Still loading Abacus access — wait a moment and try again.');
      return;
    }
    if (schoolHasAbacus && abacusEnabled && (!abacusCategory || !abacusLevel)) {
      setErr('Select Abacus category and level when Abacus access is on.');
      return;
    }
    setSaving(true);
    const base: Record<string, unknown> = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      department: department.trim() || 'General',
      qualifications: qualifications.trim(),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(schoolHasAbacus
        ? {
            abacusEnabled,
            ...(abacusEnabled ? { category: abacusCategory, level: abacusLevel } : {}),
          }
        : {}),
    };
    let res;
    if (isEdit) {
      if (password.trim()) base.password = password.trim();
      res = await updateSchoolTeacher(schoolAdminId, teacher!.id, base);
      if (res.ok && productAssignments.length) {
        res = await saveTeacherProductAssignments(
          schoolAdminId,
          teacher!.id,
          productAssignments,
        );
      }
    } else {
      res = await createSchoolTeacher(schoolAdminId, {
        ...base,
        username: username.trim(),
        password: password.trim(),
        productAssignments,
      });
    }
    setSaving(false);
    if (!res.ok) {
      setErr(res.message || 'Save failed');
      return;
    }
    onClose();
    await onSaved();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {err ? <StatusMessage text={err} /> : null}
        <SaField label="Full name *" value={fullName} onChange={setFullName} />
        {!isEdit ? (
          <SaField label="Username *" value={username} onChange={setUsername} />
        ) : null}
        <SaField label="Email (optional)" value={email} onChange={setEmail} />
        <SaField label="Phone (optional)" value={phone} onChange={setPhone} />
        <SaField label="Department" value={department} onChange={setDepartment} />
        <SaField label="Qualifications (optional)" value={qualifications} onChange={setQualifications} />
        {!isEdit ? (
          <SaField label="Password *" value={password} onChange={setPassword} />
        ) : password ? (
          <SaField label="New password" value={password} onChange={setPassword} />
        ) : (
          <SaButton label="Set new password" variant="outline" onClick={() => setPassword(' ')} />
        )}
        <TeacherProductAssignmentEditor
          rows={assignRows}
          onChange={setAssignRows}
          schoolAssignments={schoolAssignments}
          catalogProducts={products}
        />
        {schoolHasAbacus ? (
          <AbacusAccessPanel
            enabled={abacusEnabled}
            onEnabledChange={setAbacusEnabled}
            catalog={abacusCatalog}
            category={abacusCategory}
            level={abacusLevel}
            onCategoryChange={setAbacusCategory}
            onLevelChange={setAbacusLevel}
          />
        ) : null}
        <DialogFooter className="gap-2">
          <SaButton label="Cancel" variant="outline" onClick={onClose} />
          <SaButton label={isEdit ? 'Save' : 'Add Teacher'} loading={saving} onClick={() => void submit()} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
