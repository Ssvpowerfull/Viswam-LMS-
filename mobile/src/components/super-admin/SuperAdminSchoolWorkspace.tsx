import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SuperAdminBackBar } from '@/src/components/super-admin/SuperAdminBackBar';
import { SaPanel, SaStatCard, SaPageHeader } from '@/src/components/super-admin/premium-ui';
import { SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import {
  fetchSchoolClasses,
  fetchSchoolProductWorkspace,
  fetchSchoolStudents,
  fetchSchoolTeachers,
  fetchSchoolWorkspaceDetail,
  deleteSchoolStudent,
  resetSchoolStudentPassword,
  resetSchoolTeacherPassword,
  saveTeacherProductAssignments,
  type SchoolClassRow,
  type SchoolProductAssignment,
  type SchoolStudent,
  type SchoolTeacher,
} from '@/src/lib/school-workspace-api';
import { AddStudentModalNative } from '@/src/components/super-admin/AddStudentModalNative';
import { AddTeacherModalNative } from '@/src/components/super-admin/AddTeacherModalNative';
import { EditTeacherModalNative } from '@/src/components/super-admin/EditTeacherModalNative';
import { EditStudentModalNative } from '@/src/components/super-admin/EditStudentModalNative';
import { ResetPasswordModalNative } from '@/src/components/super-admin/ResetPasswordModalNative';
import { productLabel, productLabelsForClassNumber } from '@/src/lib/super-admin/products';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import {
  TeacherProductAssignmentNative,
  rowsFromTeacherApi,
  rowsToApiPayload,
  type TeacherProductRow,
} from '@/src/components/super-admin/TeacherProductAssignmentNative';
import { colors, radius, spacing } from '@/src/theme';
import { mergeListOnRefresh } from '@/src/lib/super-admin/product-code';
import { deleteSchoolAdmin } from '@/src/lib/super-admin/admins';
import {
  fetchAbacusCatalog,
  fetchAbacusSchoolByLmsAdmin,
  fetchAbacusTeachers,
  matchAbacusTeacherByLmsLogin,
} from '@/src/lib/abacus/admin';
import { AbacusAssignStudentsModalNative } from '@/src/components/super-admin/AbacusAssignStudentsModalNative';
import { schoolHasAbacusProduct } from '@/src/lib/school-abacus';
import {
  downloadStudentCsvTemplate,
  pickAndUploadStudentsCsv,
  STUDENT_CSV_HEADERS,
} from '@/src/lib/student-csv';
import {
  downloadTeacherCsvTemplate,
  pickAndUploadTeachersCsv,
  TEACHER_CSV_HEADERS,
} from '@/src/lib/teacher-csv';
import {
  downloadGeneratedStudentsCsv,
  fetchClassCapacityRemaining,
  generateStudentLogins,
  type GenerationMode,
} from '@/src/lib/student-generate';
import { AbacusCategoryLevelFieldsNative } from '@/src/components/super-admin/AbacusCategoryLevelFieldsNative';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';

type TabId = 'classes' | 'students' | 'teachers';

/** Rows rendered per window - mounting a whole school roster at once blocks the JS thread. */
const ROSTER_BATCH = 30;

const TABS: { id: TabId; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'classes', label: 'Classes', icon: 'school-outline' },
  { id: 'students', label: 'Students', icon: 'people-outline' },
  { id: 'teachers', label: 'Teachers', icon: 'person-add-outline' },
];

type Props = { schoolAdminId: string };

export function SuperAdminSchoolWorkspace({ schoolAdminId }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('classes');
  const [bootLoading, setBootLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [licensesError, setLicensesError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<{ schoolName?: string; name?: string; username?: string; email?: string; schoolCode?: string; status?: string } | null>(null);
  const [stats, setStats] = useState<{ students: number; teachers: number } | null>(null);
  const [classes, setClasses] = useState<SchoolClassRow[]>([]);
  const [students, setStudents] = useState<SchoolStudent[]>([]);
  const [teachers, setTeachers] = useState<SchoolTeacher[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [schoolAssignments, setSchoolAssignments] = useState<SchoolProductAssignment[]>([]);
  const [assignTeacher, setAssignTeacher] = useState<SchoolTeacher | null>(null);
  const [assignRows, setAssignRows] = useState<TeacherProductRow[]>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [abacusStudentsOpen, setAbacusStudentsOpen] = useState(false);
  const [abacusStudentsTeacherId, setAbacusStudentsTeacherId] = useState<string | null>(null);
  const [abacusStudentsTeacherName, setAbacusStudentsTeacherName] = useState('');
  const [abacusStudentsCeiling, setAbacusStudentsCeiling] = useState('');
  const [addTeacherOpen, setAddTeacherOpen] = useState(false);
  const [editTeacher, setEditTeacher] = useState<SchoolTeacher | null>(null);
  const [editStudent, setEditStudent] = useState<SchoolStudent | null>(null);
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [showBulkStudentUpload, setShowBulkStudentUpload] = useState(false);
  const [showBulkTeacherUpload, setShowBulkTeacherUpload] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [resetTarget, setResetTarget] = useState<
    | { kind: 'student'; id: string; name: string }
    | { kind: 'teacher'; id: string; name: string }
    | null
  >(null);
  const [abacusCatalog, setAbacusCatalog] = useState<{ name: string; levels: string[] }[]>([]);
  const [abacusDefaults, setAbacusDefaults] = useState({ category: '', level: '' });
  const [abacusSchoolId, setAbacusSchoolId] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteStudentTarget, setDeleteStudentTarget] = useState<SchoolStudent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [genClassNumber, setGenClassNumber] = useState('');
  const [genMode, setGenMode] = useState<GenerationMode>('count');
  const [genCount, setGenCount] = useState('15');
  const [genAbacusCategory, setGenAbacusCategory] = useState('');
  const [genAbacusLevel, setGenAbacusLevel] = useState('');
  const [genCapacityRemaining, setGenCapacityRemaining] = useState<number | null>(null);
  const [generating, setGenerating] = useState(false);
  const [studentLimit, setStudentLimit] = useState(ROSTER_BATCH);
  const [teacherLimit, setTeacherLimit] = useState(ROSTER_BATCH);

  const visibleStudents = useMemo(
    () => (students.length > studentLimit ? students.slice(0, studentLimit) : students),
    [students, studentLimit],
  );
  const visibleTeachers = useMemo(
    () => (teachers.length > teacherLimit ? teachers.slice(0, teacherLimit) : teachers),
    [teachers, teacherLimit],
  );

  const schoolHasAbacus = schoolHasAbacusProduct(schoolAssignments.map((a) => a.productCode));

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent === true;
    setLoadError('');
    if (silent) setRefreshing(true);
    else setBootLoading(true);
    try {
      const [detail, classRows, studentRows, teacherRows, workspace, catalog, linkedAbacus] =
        await Promise.all([
        fetchSchoolWorkspaceDetail(schoolAdminId),
        fetchSchoolClasses(schoolAdminId),
        fetchSchoolStudents(schoolAdminId),
        fetchSchoolTeachers(schoolAdminId),
        fetchSchoolProductWorkspace(schoolAdminId),
        fetchProducts(),
        fetchAbacusSchoolByLmsAdmin(schoolAdminId).catch(() => null),
      ]);
      if (detail.profile) setProfile(detail.profile);
      setStats(detail.stats);
      setClasses((prev) => mergeListOnRefresh(prev, classRows, silent));
      setStudents((prev) => mergeListOnRefresh(prev, studentRows, silent));
      setTeachers((prev) => mergeListOnRefresh(prev, teacherRows, silent));
      // workspace null + detail stats null means both license reads failed: keep what we had (HUI-042).
      const licensesFailed = !workspace && detail.stats === null;
      setLicensesError(
        licensesFailed ? "Could not load this school's licensed products. Go back and open the school again." : '',
      );
      const licenses = licensesFailed
        ? null
        : workspace?.admin?.productAssignments?.length
          ? workspace.admin.productAssignments
          : detail.productAssignments || [];
      const productCatalog = workspace?.products?.length ? workspace.products : catalog;
      if (productCatalog.length) setProducts(productCatalog);
      if (licenses) setSchoolAssignments((prev) => mergeListOnRefresh(prev, licenses, silent));
      setAbacusDefaults({
        category: linkedAbacus?.category || '',
        level: linkedAbacus?.level || '',
      });
      if (linkedAbacus?.category) {
        setGenAbacusCategory((prev) => prev || linkedAbacus.category || '');
      }
      if (linkedAbacus?.level) {
        setGenAbacusLevel((prev) => prev || linkedAbacus.level || '');
      }
      // Some API responses use raw Mongo `_id` instead of the normalized `id`.
      const rawAbacusId = (linkedAbacus as { _id?: string } | null)?._id;
      setAbacusSchoolId(String(linkedAbacus?.id || rawAbacusId || ''));
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'this school'));
    } finally {
      setBootLoading(false);
      setRefreshing(false);
    }
  }, [schoolAdminId]);

  useEffect(() => {
    void load();
    fetchAbacusCatalog()
      .then(setAbacusCatalog)
      .catch(() => setAbacusCatalog([]));
  }, [load]);

  const genClassNumberOptions = useMemo(() => {
    const nums = [
      ...new Set(classes.map((c) => String(c.classNumber || '').trim()).filter(Boolean)),
    ];
    return nums
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((num) => ({ value: num, label: `Class ${num}` }));
  }, [classes]);

  const genClassId = useMemo(() => {
    if (!genClassNumber) return '';
    const match = classes.find((c) => String(c.classNumber || '').trim() === genClassNumber);
    return match?.id || '';
  }, [classes, genClassNumber]);

  const genModeOptions = useMemo(
    () => [
      { value: 'count', label: 'Generate by count' },
      { value: 'section', label: 'Generate by section' },
      { value: 'entire_class', label: 'Generate entire class' },
    ],
    [],
  );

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
    void fetchClassCapacityRemaining(schoolAdminId, genClassId, productCode).then(
      setGenCapacityRemaining,
    );
  }, [genClassId, schoolAdminId, classes, schoolAssignments, products]);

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
      const res = await generateStudentLogins(schoolAdminId, {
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
      if (!res.ok || !res.data?.csv) {
        throw new Error(res.message || 'Generation failed');
      }
      await downloadGeneratedStudentsCsv(res.data.csv);
      await load({ silent: true });
      setMsg(
        `${res.data.count} student account(s) generated. CSV ${
          Platform.OS === 'web'
            ? 'downloaded'
            : Platform.OS === 'android'
              ? 'saved to Downloads'
              : 'ready to save'
        }.`,
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const schoolTitle = profile?.schoolName || profile?.name || 'School workspace';

  const openAssign = (teacher: SchoolTeacher) => {
    setAssignTeacher(teacher);
    setAssignRows(
      rowsFromTeacherApi(teacher.productAssignments, schoolAssignments, products),
    );
    setAssignOpen(true);
    setMsg('');
  };

  const openAbacusStudents = async (teacher: SchoolTeacher) => {
    if (!abacusSchoolId) {
      setMsg('Create the school Abacus profile first (category & level).');
      return;
    }
    try {
      const abacusTeachers = await fetchAbacusTeachers(abacusSchoolId);
      const match = matchAbacusTeacherByLmsLogin(abacusTeachers, teacher);
      if (!match) {
        setMsg('Enable Abacus on this teacher (Edit → Abacus portal), then try again.');
        return;
      }
      setAbacusStudentsTeacherId(match.id);
      setAbacusStudentsTeacherName(match.fullName || teacher.fullName);
      setAbacusStudentsCeiling(`${match.category} · ${match.level}`);
      setAbacusStudentsOpen(true);
      setMsg('');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not open students');
    }
  };

  const saveAssign = async () => {
    if (!assignTeacher) return;
    const payload = rowsToApiPayload(assignRows);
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

  const pickStudentBulkCsv = async () => {
    setSaving(true);
    setMsg('');
    try {
      const { canceled, result } = await pickAndUploadStudentsCsv(schoolAdminId);
      if (canceled) {
        setMsg('No file selected');
        return;
      }
      await load({ silent: true });
      const errCount = result?.errors?.length || 0;
      const created = result?.created ?? 0;
      setMsg(
        `Imported ${created} student(s)${errCount ? ` · ${errCount} row error(s)` : ''}`,
      );
      if (!errCount || created > 0) setShowBulkStudentUpload(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'CSV upload failed');
    } finally {
      setSaving(false);
    }
  };

  const pickTeacherBulkCsv = async () => {
    setSaving(true);
    setMsg('');
    try {
      const { canceled, result } = await pickAndUploadTeachersCsv(schoolAdminId);
      if (canceled) {
        setMsg('No file selected');
        return;
      }
      await load({ silent: true });
      const errCount = result?.errors?.length || 0;
      const created = result?.created ?? 0;
      setMsg(
        `Imported ${created} teacher(s)${errCount ? ` · ${errCount} row error(s)` : ''}`,
      );
      if (!errCount || created > 0) setShowBulkTeacherUpload(false);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'CSV upload failed');
    } finally {
      setSaving(false);
    }
  };

  const executeDeleteSchool = async () => {
    setConfirmDeleteOpen(false);
    setDeleting(true);
    setMsg('');
    try {
      const res = await deleteSchoolAdmin(schoolAdminId);
      if (res.ok) {
        router.replace('/super-admin/schools' as '/super-admin/schools');
        return;
      }
      setMsg(res.message || 'Delete failed');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const executeDeleteStudent = async () => {
    if (!deleteStudentTarget) return;
    const studentName = deleteStudentTarget.name || deleteStudentTarget.fullName || 'Student';
    setDeleteStudentTarget(null);
    setSaving(true);
    setMsg('');
    try {
      const res = await deleteSchoolStudent(schoolAdminId, deleteStudentTarget.id);
      if (!res.ok) {
        throw new Error(res.message || 'Delete failed');
      }
      await load({ silent: true });
      setMsg(`${studentName} deleted`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  if (bootLoading) return <LoadingView label="Opening school workspace…" />;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <SuperAdminBackBar
        label="Schools"
        onPress={() => router.replace('/super-admin/schools' as '/super-admin/schools')}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}
        {refreshing ? (
          <Text style={styles.refreshHint}>Refreshing…</Text>
        ) : null}
        <SaPageHeader
          eyebrow="Premium school hub"
          title={schoolTitle}
          subtitle="Classes, students, teachers, and product assignments - native app (same as web)."
          badge={profile?.status || 'Active'}
        />

        <View style={styles.statRow}>
          <SaStatCard label="Students" value={stats?.students ?? '—'} icon="people-outline" accent="emerald" />
          <SaStatCard label="Teachers" value={stats?.teachers ?? '—'} icon="school-outline" accent="sky" />
          {profile?.schoolCode ? (
            <SaStatCard label="Code" value={profile.schoolCode} icon="barcode-outline" accent="navy" valueSingleLine />
          ) : null}
        </View>

        {profile?.username || profile?.email ? (
          <Text style={styles.adminLine}>Admin login · {profile?.username || profile?.email}</Text>
        ) : null}

        <SaButton
          label="Delete school"
          variant="danger"
          onPress={() => setConfirmDeleteOpen(true)}
          disabled={deleting}
          loading={deleting}
        />

        <SaMessage text={msg} type={msg.includes('fail') || msg.includes('Enable') ? 'error' : msg ? 'ok' : 'info'} />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll}>
          <View style={styles.tabRow}>
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[styles.tab, active && styles.tabActive]}
                  onPress={() => setTab(t.id)}
                >
                  <Ionicons name={t.icon} size={16} color={active ? '#fff' : colors.textMuted} />
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {tab === 'classes' ? (
          <SaPanel title="Classes">
            {schoolAssignments.length > 0 ? (
              <View style={styles.productChips}>
                {schoolAssignments.map((row) => (
                  <View key={row.productCode} style={styles.productChip}>
                    <Text style={styles.productChipText}>
                      {productLabel(row.productCode, products)}
                      {row.classLicenses?.length
                        ? ` · ${row.classLicenses.length} slots`
                        : row.classesFrom && row.classesTo
                          ? ` · ${row.classesFrom}–${row.classesTo}`
                          : ''}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {classes.length === 0 ? (
              <Text style={styles.empty}>No classes yet.</Text>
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
                      : '-';
                return (
                <View key={c.id} style={styles.rowCard}>
                  <Text style={styles.rowTitle}>{c.name || `Class ${c.classNumber}${c.section || ''}`}</Text>
                  <Text style={styles.rowMeta}>
                    Product{productNames.length === 1 ? '' : 's'}: {productLine} · {c.studentCount ?? 0} students
                  </Text>
                  {c.subject ? <Text style={styles.rowMeta}>{c.subject}</Text> : null}
                </View>
              );
              })
            )}
          </SaPanel>
        ) : null}

        {tab === 'students' ? (
          <>
          <SaPanel
            title="Quick Student Login Generator"
            subtitle="Generate logins instantly - no CSV upload needed"
          >
            <Text style={styles.bulkHint}>
              Pick the class number from the dropdown, then generate. Usernames use the school prefix
              and class number (e.g. VIS100001). Credentials are saved to CSV automatically.
            </Text>
            {genClassNumberOptions.length === 0 ? (
              <Text style={styles.emptyInline}>Create a class first (Classes tab).</Text>
            ) : (
              <>
                <OttFilterDropdown
                  label="Class"
                  value={genClassNumber || genClassNumberOptions[0]?.value || ''}
                  options={genClassNumberOptions}
                  onChange={setGenClassNumber}
                />
                <OttFilterDropdown
                  label="Generation mode"
                  value={genMode}
                  options={genModeOptions}
                  onChange={(v) => setGenMode(v as GenerationMode)}
                />
              </>
            )}
            {genMode === 'count' ? (
              <>
                <Text style={styles.genLabel}>Number of students</Text>
                <View style={styles.countRow}>
                  <Pressable
                    style={styles.countBtn}
                    onPress={() => setGenCount(String(Math.max(1, (parseInt(genCount, 10) || 1) - 1)))}
                  >
                    <Text style={styles.countBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.countValue}>{genCount}</Text>
                  <Pressable
                    style={styles.countBtn}
                    onPress={() => setGenCount(String((parseInt(genCount, 10) || 1) + 1))}
                  >
                    <Text style={styles.countBtnText}>+</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <Text style={styles.rowMeta}>
                {genCapacityRemaining != null
                  ? `${genCapacityRemaining} remaining licensed slot(s) for this class`
                  : 'Select a class to see capacity'}
              </Text>
            )}
            {genCapacityRemaining != null ? (
              <Text style={styles.rowMeta}>Licensed capacity: {genCapacityRemaining} slot(s) left</Text>
            ) : null}
            {schoolHasAbacus ? (
              <>
                <Text style={styles.genLabel}>Abacus level for all generated students</Text>
                <AbacusCategoryLevelFieldsNative
                  catalog={abacusCatalog}
                  category={genAbacusCategory}
                  level={genAbacusLevel}
                  onCategoryChange={setGenAbacusCategory}
                  onLevelChange={setGenAbacusLevel}
                />
              </>
            ) : null}
            <SaButton
              label={generating ? 'Generating…' : 'Generate Student Logins'}
              onPress={() => void runQuickGenerate()}
              loading={generating}
              disabled={
                !genClassId ||
                generating ||
                (schoolHasAbacus && (!genAbacusCategory || !genAbacusLevel))
              }
            />
          </SaPanel>

          <SaPanel title="Students" subtitle="Add students with class and login - same as web">
            {!showBulkStudentUpload ? (
              <View style={styles.studentTopActions}>
                <SaButton
                  label="+ Add Student"
                  onPress={() => {
                    setAddStudentOpen(true);
                    setMsg('');
                  }}
                />
                <SaButton
                  label="Bulk CSV upload"
                  onPress={() => setShowBulkStudentUpload(true)}
                  variant="outline"
                />
              </View>
            ) : (
              <>
                <Text style={styles.bulkHint}>
                  Download the template, fill one row per student, then upload the file here.
                </Text>
                <Text style={styles.csvHeaders}>{STUDENT_CSV_HEADERS}</Text>
                <SaButton
                  label="Download template"
                  onPress={() => {
                    void downloadStudentCsvTemplate()
                      .then(() =>
                        setMsg(
                          Platform.OS === 'android'
                            ? 'Template saved to Downloads'
                            : 'Template ready - save to Files',
                        ),
                      )
                      .catch((err) =>
                        setMsg(err instanceof Error ? err.message : 'Download failed'),
                      );
                  }}
                  variant="outline"
                />
                <SaButton
                  label="Choose CSV / Excel file"
                  onPress={() => void pickStudentBulkCsv()}
                  loading={saving}
                />
                <SaButton
                  label="Cancel"
                  onPress={() => setShowBulkStudentUpload(false)}
                  variant="outline"
                />
              </>
            )}
            {students.length === 0 ? (
              <Text style={styles.empty}>No students yet. Add manually or upload CSV.</Text>
            ) : (
              visibleStudents.map((s) => (
                <View key={s.id} style={styles.rowCard}>
                  <Text style={styles.rowTitle}>{s.name || s.fullName}</Text>
                  <Text style={styles.rowMeta}>{s.username || s.email || '-'}</Text>
                  <Text style={styles.rowMeta}>
                    Class {s.classNumber || '-'} · {s.isActive === false ? 'Inactive' : 'Active'}
                  </Text>
                  <View style={styles.rowActions}>
                    <Pressable style={styles.resetBtn} onPress={() => setEditStudent(s)}>
                      <Ionicons name="create-outline" size={16} color={colors.navy} />
                      <Text style={styles.resetBtnText}>Edit / Products</Text>
                    </Pressable>
                    <Pressable
                      style={styles.resetBtn}
                      onPress={() =>
                        setResetTarget({
                          kind: 'student',
                          id: s.id,
                          name: s.name || s.fullName || 'Student',
                        })
                      }
                    >
                      <Ionicons name="key-outline" size={16} color={colors.navy} />
                      <Text style={styles.resetBtnText}>Reset</Text>
                    </Pressable>
                    <Pressable style={styles.deleteBtn} onPress={() => setDeleteStudentTarget(s)}>
                      <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      <Text style={styles.deleteBtnText}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )}
            {students.length > visibleStudents.length ? (
              <Pressable
                style={styles.showMoreBtn}
                onPress={() => setStudentLimit((n) => n + ROSTER_BATCH)}
              >
                <Text style={styles.showMoreText}>
                  Show more ({students.length - visibleStudents.length} remaining)
                </Text>
              </Pressable>
            ) : null}
          </SaPanel>
          </>
        ) : null}

        {tab === 'teachers' ? (
          <SaPanel title="Teachers" subtitle="Add teachers with product assignments - same flow as web">
            {!showBulkTeacherUpload ? (
              <View style={styles.studentTopActions}>
                <SaButton
                  label="+ Add Teacher"
                  onPress={() => {
                    setAddTeacherOpen(true);
                    setMsg('');
                  }}
                />
                <SaButton
                  label="Bulk CSV upload"
                  onPress={() => setShowBulkTeacherUpload(true)}
                  variant="outline"
                />
              </View>
            ) : (
              <>
                <Text style={styles.bulkHint}>
                  Download the template, fill one row per teacher, then upload the file here.
                </Text>
                <Text style={styles.csvHeaders}>{TEACHER_CSV_HEADERS}</Text>
                <SaButton
                  label="Download template"
                  onPress={() => {
                    void downloadTeacherCsvTemplate()
                      .then(() =>
                        setMsg(
                          Platform.OS === 'android'
                            ? 'Template saved to Downloads'
                            : 'Template ready - save to Files',
                        ),
                      )
                      .catch((err) =>
                        setMsg(err instanceof Error ? err.message : 'Download failed'),
                      );
                  }}
                  variant="outline"
                />
                <SaButton
                  label="Choose CSV / Excel file"
                  onPress={() => void pickTeacherBulkCsv()}
                  loading={saving}
                />
                <SaButton
                  label="Cancel"
                  onPress={() => setShowBulkTeacherUpload(false)}
                  variant="outline"
                />
              </>
            )}
            {teachers.length === 0 ? (
              <Text style={styles.empty}>No teachers yet. Add manually or upload CSV.</Text>
            ) : (
              visibleTeachers.map((t) => (
                <View key={t.id} style={styles.rowCard}>
                  <Text style={styles.rowTitle}>{t.fullName}</Text>
                  <Text style={styles.rowMeta}>{t.username || t.email || '-'}</Text>
                  <View style={styles.rowActions}>
                    <Pressable style={styles.resetBtn} onPress={() => setEditTeacher(t)}>
                      <Ionicons name="create-outline" size={16} color={colors.navy} />
                      <Text style={styles.resetBtnText}>Edit</Text>
                    </Pressable>
                    <Pressable style={styles.resetBtn} onPress={() => setResetTarget({ kind: 'teacher', id: t.id, name: t.fullName })}>
                      <Ionicons name="key-outline" size={16} color={colors.navy} />
                      <Text style={styles.resetBtnText}>Reset</Text>
                    </Pressable>
                    <Pressable style={styles.assignBtn} onPress={() => openAssign(t)}>
                      <Ionicons name="layers-outline" size={18} color={colors.emerald} />
                      <Text style={styles.assignBtnText}>Products</Text>
                    </Pressable>
                    {schoolHasAbacus ? (
                      <Pressable style={styles.assignBtn} onPress={() => void openAbacusStudents(t)}>
                        <Ionicons name="people-outline" size={18} color={colors.emerald} />
                        <Text style={styles.assignBtnText}>Students</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={styles.productChips}>
                    {(t.productAssignments || []).map((row) => (
                      <View key={row.productCode} style={styles.productChip}>
                        <Text style={styles.productChipText}>
                          {productLabel(row.productCode, products)}
                          {row.classLicenses?.length ? ` · ${row.classLicenses.length} slots` : ''}
                        </Text>
                      </View>
                    ))}
                    {!(t.productAssignments || []).length && t.department ? (
                      <Text style={styles.rowMeta}>Product: {t.department}</Text>
                    ) : null}
                    {!(t.productAssignments || []).length && !t.department ? (
                      <Text style={styles.rowMeta}>No products assigned</Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}
            {teachers.length > visibleTeachers.length ? (
              <Pressable
                style={styles.showMoreBtn}
                onPress={() => setTeacherLimit((n) => n + ROSTER_BATCH)}
              >
                <Text style={styles.showMoreText}>
                  Show more ({teachers.length - visibleTeachers.length} remaining)
                </Text>
              </Pressable>
            ) : null}
          </SaPanel>
        ) : null}
      </ScrollView>

      <AddTeacherModalNative
        visible={addTeacherOpen}
        schoolAdminId={schoolAdminId}
        products={products}
        licensesError={licensesError}
        schoolAssignments={schoolAssignments}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        onClose={() => setAddTeacherOpen(false)}
        onCreated={async () => {
          await load({ silent: true });
          setMsg('Teacher added - classes are ready for students.');
        }}
      />

      <EditTeacherModalNative
        visible={!!editTeacher}
        schoolAdminId={schoolAdminId}
        teacher={editTeacher}
        products={products}
        schoolAssignments={schoolAssignments}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId || undefined}
        onClose={() => setEditTeacher(null)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Teacher updated');
        }}
      />

      <EditStudentModalNative
        products={products}
        schoolAssignments={schoolAssignments}
        visible={!!editStudent}
        schoolAdminId={schoolAdminId}
        student={editStudent}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        abacusSchoolId={abacusSchoolId || undefined}
        onClose={() => setEditStudent(null)}
        onSaved={async () => {
          await load({ silent: true });
          setMsg('Student updated');
        }}
      />

      <AddStudentModalNative
        visible={addStudentOpen}
        schoolAdminId={schoolAdminId}
        products={products}
        licensesError={licensesError}
        schoolAssignments={schoolAssignments}
        schoolHasAbacus={schoolHasAbacus}
        abacusCatalog={abacusCatalog}
        abacusDefaults={abacusDefaults}
        onClose={() => setAddStudentOpen(false)}
        onCreated={async () => {
          await load({ silent: true });
          setMsg('Student added successfully.');
        }}
      />

      <ResetPasswordModalNative
        visible={!!resetTarget}
        title={`Reset ${resetTarget?.kind === 'teacher' ? 'teacher' : 'student'} password`}
        subtitle={resetTarget?.name}
        onClose={() => setResetTarget(null)}
        onSubmit={async (password) => {
          if (!resetTarget) return { ok: false, message: 'No user selected' };
          const res =
            resetTarget.kind === 'teacher'
              ? await resetSchoolTeacherPassword(schoolAdminId, resetTarget.id, password)
              : await resetSchoolStudentPassword(schoolAdminId, resetTarget.id, password);
          if (res.ok) setMsg('Password reset successfully');
          return res;
        }}
      />

      <Modal visible={assignOpen} animationType="slide" onRequestClose={() => setAssignOpen(false)}>
        <SafeAreaView style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Assign products</Text>
            <Text style={styles.modalSub}>{assignTeacher?.fullName}</Text>
          </View>
          <View style={styles.modalBody}>
            <TeacherProductAssignmentNative
              rows={assignRows}
              onChange={setAssignRows}
              schoolAssignments={schoolAssignments}
              products={products}
            />
          </View>
          <View style={styles.modalFooter}>
            <SaButton label="Cancel" variant="outline" onPress={() => setAssignOpen(false)} />
            <SaButton label="Save assignments" onPress={() => void saveAssign()} loading={saving} />
          </View>
        </SafeAreaView>
      </Modal>

      <AbacusAssignStudentsModalNative
        visible={abacusStudentsOpen}
        abacusTeacherId={abacusStudentsTeacherId}
        teacherName={abacusStudentsTeacherName}
        teacherCeilingLabel={abacusStudentsCeiling || undefined}
        onClose={() => {
          setAbacusStudentsOpen(false);
          setAbacusStudentsTeacherId(null);
          setAbacusStudentsTeacherName('');
          setAbacusStudentsCeiling('');
        }}
        onSaved={() => {
          setMsg('Abacus students assigned');
          void load({ silent: true });
        }}
      />

      <Modal
        visible={confirmDeleteOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmDeleteOpen(false)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Delete school?</Text>
            <Text style={styles.confirmBody}>
              Remove {profile?.schoolName || profile?.name || 'this school'} and all associated
              data? This cannot be undone.
            </Text>
            <View style={styles.confirmActions}>
              <SaButton
                label="Cancel"
                variant="outline"
                onPress={() => setConfirmDeleteOpen(false)}
              />
              <SaButton
                label="Delete"
                variant="danger"
                onPress={() => void executeDeleteSchool()}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={!!deleteStudentTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteStudentTarget(null)}
      >
        <View style={styles.confirmBackdrop}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Delete student?</Text>
            <Text style={styles.confirmBody}>
              Remove {deleteStudentTarget?.name || deleteStudentTarget?.fullName || 'this student'}?
              This cannot be undone.
            </Text>
            <View style={styles.confirmActions}>
              <SaButton
                label="Cancel"
                variant="outline"
                onPress={() => setDeleteStudentTarget(null)}
              />
              <SaButton
                label="Delete"
                variant="danger"
                onPress={() => void executeDeleteStudent()}
              />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={deleting} transparent animationType="fade">
        <View style={styles.deletingBackdrop}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.deletingText}>Deleting school…</Text>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  showMoreBtn: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  showMoreText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  adminLine: { fontSize: 12, color: colors.textMuted },
  refreshHint: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginBottom: 4 },
  tabScroll: { maxHeight: 48 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  tabActive: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  tabTextActive: { color: '#fff' },
  empty: { textAlign: 'center', color: colors.textMuted, paddingVertical: 20 },
  rowCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.white,
  },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  rowMeta: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(0,51,102,0.25)',
    backgroundColor: 'rgba(0,51,102,0.06)',
  },
  resetBtnText: { fontSize: 12, fontWeight: '700', color: colors.navy },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(192,57,43,0.35)',
    backgroundColor: 'rgba(192,57,43,0.08)',
  },
  deleteBtnText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  assignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.35)',
    backgroundColor: 'rgba(0,168,107,0.08)',
  },
  assignBtnText: { fontSize: 12, fontWeight: '700', color: colors.emerald },
  studentTopActions: { gap: spacing.sm, marginBottom: spacing.sm },
  genLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.navy,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  classChipScroll: { marginBottom: spacing.sm },
  classChipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  classChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  classChipActive: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  classChipText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  classChipTextActive: { color: '#fff' },
  emptyInline: { fontSize: 12, color: colors.textMuted, paddingVertical: 8 },
  modeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  modeLabel: { fontSize: 13, color: colors.navy },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: spacing.sm,
  },
  countBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  countBtnText: { fontSize: 18, fontWeight: '700', color: colors.navy },
  countValue: { fontSize: 18, fontWeight: '700', color: colors.navy, minWidth: 32, textAlign: 'center' },
  bulkHint: { fontSize: 12, color: colors.textMuted, marginBottom: 6, lineHeight: 17 },
  csvHeaders: {
    fontSize: 10,
    color: colors.textMuted,
    lineHeight: 14,
    marginBottom: spacing.sm,
    fontFamily: 'monospace',
  },
  productChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  productChip: {
    backgroundColor: colors.navy,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  productChipText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  modalRoot: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    padding: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.navy },
  modalSub: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  modalBody: { flex: 1, padding: spacing.lg },
  modalFooter: { padding: spacing.lg, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  confirmBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    marginBottom: 8,
  },
  confirmBody: {
    fontSize: 14,
    color: colors.textMuted,
    lineHeight: 20,
    marginBottom: spacing.md,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 10,
  },
  deletingBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  deletingText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
