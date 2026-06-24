import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LoadingView } from '@/src/components/LoadingView';
import {
  ChipRow,
  SaButton,
  SaField,
  SaMessage,
  SectionTitle,
} from '@/src/components/super-admin/form-ui';
import { SaPanel, SaSegmentTabs } from '@/src/components/super-admin/premium-ui';
import {
  addAbacusCategory,
  addAbacusLevel,
  assignAbacusStudentsToTeacher,
  createAbacusSchool,
  createAbacusStudent,
  createAbacusTeacher,
  deleteAbacusSchool,
  deleteAbacusStudent,
  deleteAbacusTeacher,
  fetchAbacusCatalog,
  fetchPreviewSchoolLoginUsername,
  fetchAbacusSchools,
  fetchAbacusStudents,
  fetchAbacusTeachers,
  fetchAbacusTeacherStudents,
  fetchNextAbacusUsername,
  abacusDisplayUsername,
  getTeacherUsernameBase,
  getStudentUsernameBase,
  previewNextAbacusUsernameLocal,
  updateAbacusSchool,
  updateAbacusStudent,
  updateAbacusTeacher,
  uploadAbacusStudentsCsv,
  uploadAbacusTeachersCsv,
  ABACUS_CSV_STUDENT_HEADERS,
  ABACUS_CSV_TEACHER_HEADERS,
} from '@/src/lib/abacus/admin';
import type {
  AbacusCategory,
  AbacusSchool,
  AbacusStudent,
  AbacusTeacher,
  AbacusTeacherStudentCandidate,
  CreateAbacusSchoolInput,
  UpdateAbacusSchoolInput,
} from '@/src/lib/abacus/types';
import { isValidOptionalAbacusLogin, normalizeAbacusLoginId } from '@/src/lib/abacus-api';
import { formatPhoneInputValue, isValidOptionalPhoneTenDigits } from '@/src/lib/phone';
import { colors, radius, spacing } from '@/src/theme';

type TopTab = 'schools' | 'catalog';
type SchoolTab = 'teachers' | 'students';

export function SuperAdminAbacusManager() {
  const [loading, setLoading] = useState(true);
  const [topTab, setTopTab] = useState<TopTab>('schools');
  const [schools, setSchools] = useState<AbacusSchool[]>([]);
  const [catalog, setCatalog] = useState<AbacusCategory[]>([]);
  const [selectedSchool, setSelectedSchool] = useState<AbacusSchool | null>(null);
  const [schoolTab, setSchoolTab] = useState<SchoolTab>('teachers');
  const [teachers, setTeachers] = useState<AbacusTeacher[]>([]);
  const [students, setStudents] = useState<AbacusStudent[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [showSchoolForm, setShowSchoolForm] = useState(false);
  const [editSchoolId, setEditSchoolId] = useState<string | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [schoolCategory, setSchoolCategory] = useState('');
  const [schoolLevel, setSchoolLevel] = useState('');
  const [schoolUsername, setSchoolUsername] = useState('');
  const [schoolPassword, setSchoolPassword] = useState('');
  const [showSchoolPassword, setShowSchoolPassword] = useState(false);

  const [showTeacherForm, setShowTeacherForm] = useState(false);
  const [editTeacherId, setEditTeacherId] = useState<string | null>(null);
  const [editTeacherLogin, setEditTeacherLogin] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherUsername, setTeacherUsername] = useState('');
  const [teacherSuggestedUsername, setTeacherSuggestedUsername] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [teacherPhone, setTeacherPhone] = useState('');
  const [teacherCategory, setTeacherCategory] = useState('');
  const [teacherLevel, setTeacherLevel] = useState('');

  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editStudentId, setEditStudentId] = useState<string | null>(null);
  const [studentName, setStudentName] = useState('');
  const [studentUsername, setStudentUsername] = useState('');
  const [studentSuggestedUsername, setStudentSuggestedUsername] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentClass, setStudentClass] = useState('');
  const [studentCategory, setStudentCategory] = useState('');
  const [studentLevel, setStudentLevel] = useState('');

  const [assignTeacher, setAssignTeacher] = useState<AbacusTeacher | null>(null);
  const [assignCandidates, setAssignCandidates] = useState<AbacusTeacherStudentCandidate[]>([]);
  const [assignSelected, setAssignSelected] = useState<string[]>([]);

  const [newCategory, setNewCategory] = useState('');
  const [newLevelCat, setNewLevelCat] = useState('');
  const [newLevelName, setNewLevelName] = useState('');

  const categoryChips = useMemo(
    () => catalog.map((c) => ({ id: c.name, label: c.name })),
    [catalog],
  );

  const levelsFor = useCallback(
    (category: string) => catalog.find((c) => c.name === category)?.levels || [],
    [catalog],
  );

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      const [schoolRows, catRows] = await Promise.all([fetchAbacusSchools(), fetchAbacusCatalog()]);
      setSchools(schoolRows);
      setCatalog(catRows);
      const firstCat = catRows[0]?.name || '';
      setTeacherCategory((p) => p || firstCat);
      setStudentCategory((p) => p || firstCat);
      setSchoolCategory((p) => p || firstCat);
      setNewLevelCat((p) => p || firstCat);
      const firstLevel = catRows[0]?.levels?.[0] || '';
      setTeacherLevel((p) => p || firstLevel);
      setStudentLevel((p) => p || firstLevel);
      setSchoolLevel((p) => p || firstLevel);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSchoolDetail = useCallback(async (school: AbacusSchool) => {
    try {
      const [t, s] = await Promise.all([
        fetchAbacusTeachers(school.id),
        fetchAbacusStudents(school.id),
      ]);
      setTeachers(t);
      setStudents(s);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to load school');
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (selectedSchool) void loadSchoolDetail(selectedSchool);
  }, [selectedSchool, loadSchoolDetail]);

  useEffect(() => {
    if (!showSchoolForm || editSchoolId) return;
    const name = schoolName.trim();
    const code = schoolCode.trim();
    if (!name || code.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void fetchPreviewSchoolLoginUsername(name, code, 'teacher')
        .then((username) => {
          if (!cancelled) setSchoolUsername(username);
        })
        .catch(() => {});
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showSchoolForm, editSchoolId, schoolName, schoolCode]);

  const openSchool = (school: AbacusSchool) => {
    setSelectedSchool(school);
    setSchoolTab('teachers');
    setMsg('');
  };

  const pickCsv = async (kind: 'teachers' | 'students') => {
    if (!selectedSchool) return;
    const headers = kind === 'teachers' ? ABACUS_CSV_TEACHER_HEADERS : ABACUS_CSV_STUDENT_HEADERS;
    Alert.alert(
      'CSV upload',
      `Required columns: ${headers}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Choose file', onPress: () => void pickCsvFile(kind) },
      ],
    );
  };

  const pickCsvFile = async (kind: 'teachers' | 'students') => {
    if (!selectedSchool) return;
    const pick = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: [
        'text/csv',
        'text/comma-separated-values',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ],
    });
    if (pick.canceled || !pick.assets?.[0]) return;
    const asset = pick.assets[0];
    setSaving(true);
    setMsg('');
    try {
      const result =
        kind === 'teachers'
          ? await uploadAbacusTeachersCsv(
              selectedSchool.id,
              asset.uri,
              asset.name || 'teachers.csv',
              asset.mimeType || 'text/csv',
            )
          : await uploadAbacusStudentsCsv(
              selectedSchool.id,
              asset.uri,
              asset.name || 'students.csv',
              asset.mimeType || 'text/csv',
            );
      await loadSchoolDetail(selectedSchool);
      const errCount = result.errors?.length || 0;
      setMsg(
        `Imported ${result.created} ${kind}${errCount ? ` · ${errCount} row error(s)` : ''}`,
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'CSV upload failed');
    } finally {
      setSaving(false);
    }
  };

  const resetSchoolForm = () => {
    const firstCat = catalog[0]?.name || '';
    const firstLevel = catalog[0]?.levels?.[0] || '';
    setEditSchoolId(null);
    setSchoolName('');
    setSchoolCode('');
    setSchoolCategory(firstCat);
    setSchoolLevel(firstLevel);
    setSchoolUsername('');
    setSchoolPassword('');
    setShowSchoolPassword(false);
  };

  const startEditSchool = (school: AbacusSchool) => {
    setEditSchoolId(school.id);
    setSchoolName(school.name);
    setSchoolCode(school.schoolCode);
    setSchoolCategory(school.category || catalog[0]?.name || '');
    setSchoolLevel(school.level || catalog[0]?.levels?.[0] || '');
    setSchoolUsername('');
    setSchoolPassword('');
    setShowSchoolPassword(false);
    setShowSchoolForm(true);
  };

  const removeSchool = (school: AbacusSchool) => {
    Alert.alert(
      'Delete school',
      `Delete "${school.name}"? Teachers and students will be deactivated.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setSaving(true);
              try {
                await deleteAbacusSchool(school.id);
                setSchools((prev) => prev.filter((s) => s.id !== school.id));
                if (selectedSchool?.id === school.id) setSelectedSchool(null);
                setMsg('School deleted');
              } catch (err) {
                setMsg(err instanceof Error ? err.message : 'Delete failed');
              } finally {
                setSaving(false);
              }
            })();
          },
        },
      ],
    );
  };

  const saveSchool = async () => {
    const name = schoolName.trim();
    const code = schoolCode.trim();
    const username = schoolUsername.trim();
    const password = schoolPassword.trim();
    if (!name) {
      setMsg('School name is required');
      return;
    }
    if (!schoolCategory || !schoolLevel) {
      setMsg('Select school abacus category and level');
      return;
    }
    if (editSchoolId) {
      setSaving(true);
      setMsg('');
      try {
        const updated = await updateAbacusSchool(editSchoolId, {
          name,
          category: schoolCategory,
          level: schoolLevel,
        });
        setSchools((prev) => prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s)));
        if (selectedSchool?.id === updated.id) {
          setSelectedSchool((prev) => (prev ? { ...prev, ...updated } : prev));
        }
        setShowSchoolForm(false);
        resetSchoolForm();
        setMsg('School updated');
      } catch (err) {
        setMsg(err instanceof Error ? err.message : 'Update failed');
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!code) {
      setMsg('School code is required');
      return;
    }
    if (username && !isValidOptionalAbacusLogin(username)) {
      setMsg('Invalid username format');
      return;
    }
    if (password.length < 6) {
      setMsg('Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      const created = await createAbacusSchool({
        name,
        schoolCode: code,
        category: schoolCategory,
        level: schoolLevel,
        ...(username ? { username: normalizeAbacusLoginId(username) } : {}),
        password,
      });
      setShowSchoolForm(false);
      resetSchoolForm();
      await loadBase();
      const loginUsername = created.teacherLogin?.username || username;
      Alert.alert(
        'School created',
        `Sign in to Abacus with teacher login:\n\n${loginUsername}\n\nUse the password you just set. Student IDs (e.g. DEMOABS00001) are not school logins.`,
      );
      setMsg('School created with teacher login');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const openAddTeacher = () => {
    const suggested = previewNextAbacusUsernameLocal('teacher', teachers, selectedSchool);
    setEditTeacherId(null);
    setEditTeacherLogin('');
    setTeacherName('');
    setTeacherSuggestedUsername(suggested);
    setTeacherUsername(suggested);
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setTeacherPhone('');
    setShowTeacherForm(true);
    if (selectedSchool) {
      void fetchNextAbacusUsername(selectedSchool.id, 'teacher')
        .then((username) => {
          setTeacherSuggestedUsername(username);
          setTeacherUsername((u) => u || username);
        })
        .catch(() => {
          setTeacherSuggestedUsername((s) => s || suggested);
          setTeacherUsername((u) => u || suggested);
        });
    }
  };

  const openAddStudent = () => {
    const suggested = previewNextAbacusUsernameLocal('student', students, selectedSchool);
    setEditStudentId(null);
    setStudentName('');
    setStudentSuggestedUsername(suggested);
    setStudentUsername(suggested);
    setStudentPassword('');
    setStudentClass('');
    setShowStudentForm(true);
    if (selectedSchool) {
      void fetchNextAbacusUsername(selectedSchool.id, 'student')
        .then((username) => {
          setStudentSuggestedUsername(username);
          setStudentUsername((u) => u || username);
        })
        .catch(() => {
          setStudentSuggestedUsername((s) => s || suggested);
          setStudentUsername((u) => u || suggested);
        });
    }
  };

  const resetTeacherForm = () => {
    setShowTeacherForm(false);
    setEditTeacherId(null);
    setEditTeacherLogin('');
    setTeacherName('');
    setTeacherUsername('');
    setTeacherSuggestedUsername('');
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setTeacherPhone('');
  };

  const startEditTeacher = (t: AbacusTeacher) => {
    setEditTeacherId(t.id);
    const login = abacusDisplayUsername(t);
    setEditTeacherLogin(login);
    setTeacherName(t.fullName);
    setTeacherSuggestedUsername(login);
    setTeacherUsername(login);
    setTeacherPassword('');
    setShowTeacherPassword(false);
    setTeacherPhone(t.phone || '');
    setTeacherCategory(t.category);
    setTeacherLevel(t.level);
    setShowTeacherForm(true);
  };

  const saveTeacher = async () => {
    const name = teacherName.trim();
    if (!selectedSchool || !name) {
      setMsg('Name is required');
      return;
    }
    if (name.includes('@')) {
      setMsg('Use Name for full name, not an email address.');
      return;
    }
    if (!isValidOptionalPhoneTenDigits(teacherPhone)) {
      setMsg('Phone must be empty or 10 digits');
      return;
    }
    if (!editTeacherId && !teacherPassword.trim()) {
      setMsg('Password required for new teacher');
      return;
    }
    const loginRaw = teacherUsername.trim() || teacherSuggestedUsername.trim();
    if (!editTeacherId && (!loginRaw || !isValidOptionalAbacusLogin(loginRaw))) {
      setMsg('Username: 4–40 letters/numbers, or use the suggested value');
      return;
    }
    if (editTeacherId && loginRaw && !isValidOptionalAbacusLogin(loginRaw)) {
      setMsg('Username: 4–40 letters/numbers');
      return;
    }
    const loginId = loginRaw ? normalizeAbacusLoginId(loginRaw) : '';
    setSaving(true);
    setMsg('');
    const body: Record<string, string> = {
      fullName: name,
      phone: formatPhoneInputValue(teacherPhone),
      category: teacherCategory,
      level: teacherLevel,
    };
    if (teacherPassword.trim()) body.password = teacherPassword.trim();
    if (!editTeacherId) {
      body.email = loginId;
    } else if (loginId && loginId !== normalizeAbacusLoginId(editTeacherLogin)) {
      body.email = loginId;
    }
    try {
      if (editTeacherId) {
        await updateAbacusTeacher(editTeacherId, body);
        setMsg('Teacher updated');
      } else {
        const created = await createAbacusTeacher(selectedSchool.id, body);
        setMsg(`Teacher added · login ${abacusDisplayUsername(created)}`);
      }
      resetTeacherForm();
      await loadSchoolDetail(selectedSchool);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const resetStudentForm = () => {
    setShowStudentForm(false);
    setEditStudentId(null);
    setStudentName('');
    setStudentUsername('');
    setStudentSuggestedUsername('');
    setStudentPassword('');
    setStudentClass('');
  };

  const startEditStudent = (s: AbacusStudent) => {
    setEditStudentId(s.id);
    const login = abacusDisplayUsername(s);
    setStudentName(s.fullName);
    setStudentSuggestedUsername(login);
    setStudentUsername(login);
    setStudentPassword('');
    setStudentClass(s.className);
    setStudentCategory(s.category);
    setStudentLevel(s.level);
    setShowStudentForm(true);
  };

  const saveStudent = async () => {
    if (!selectedSchool || !studentName.trim()) {
      setMsg('Name is required');
      return;
    }
    if (!editStudentId && !studentPassword.trim()) {
      setMsg('Password required for new student');
      return;
    }
    const loginRaw = studentUsername.trim() || studentSuggestedUsername.trim();
    if (!editStudentId && (!loginRaw || !isValidOptionalAbacusLogin(loginRaw))) {
      setMsg('Username: 4–40 letters/numbers, or use the suggested value');
      return;
    }
    const loginId = loginRaw ? normalizeAbacusLoginId(loginRaw) : '';
    setSaving(true);
    setMsg('');
    const body: Record<string, string> = {
      fullName: studentName.trim(),
      class: studentClass.trim(),
      category: studentCategory,
      level: studentLevel,
    };
    if (studentPassword.trim()) body.password = studentPassword.trim();
    if (!editStudentId) {
      body.email = loginId;
    } else if (loginId && loginId !== normalizeAbacusLoginId(studentSuggestedUsername)) {
      body.email = loginId;
    }
    try {
      if (editStudentId) {
        await updateAbacusStudent(editStudentId, body);
      } else {
        await createAbacusStudent(selectedSchool.id, body);
      }
      resetStudentForm();
      await loadSchoolDetail(selectedSchool);
      setMsg(editStudentId ? 'Student updated' : 'Student added');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const openAssign = async (teacher: AbacusTeacher) => {
    setAssignTeacher(teacher);
    setMsg('');
    try {
      const rows = await fetchAbacusTeacherStudents(teacher.id);
      setAssignCandidates(rows);
      setAssignSelected(rows.filter((r) => r.assigned).map((r) => r.id));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to load students');
    }
  };

  const saveAssign = async () => {
    if (!assignTeacher || !selectedSchool) return;
    setSaving(true);
    try {
      await assignAbacusStudentsToTeacher(assignTeacher.id, assignSelected);
      setAssignTeacher(null);
      await loadSchoolDetail(selectedSchool);
      setMsg('Students assigned');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Assign failed');
    } finally {
      setSaving(false);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) return;
    setSaving(true);
    try {
      setCatalog(await addAbacusCategory(newCategory.trim()));
      setNewCategory('');
      setMsg('Category added');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const addLevel = async () => {
    if (!newLevelCat || !newLevelName.trim()) return;
    setSaving(true);
    try {
      setCatalog(await addAbacusLevel(newLevelCat, newLevelName.trim()));
      setNewLevelName('');
      setMsg('Level added');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingView label="Loading Abacus…" />;

  if (assignTeacher) {
    return (
      <View style={styles.wrap}>
        <SectionTitle>
          Assign students — {assignTeacher.fullName} (up to {assignTeacher.category} ·{' '}
          {assignTeacher.level})
        </SectionTitle>
        <SaMessage text={msg} type={msg.includes('fail') ? 'error' : 'ok'} />
        {assignCandidates.map((c) => {
          const checked = assignSelected.includes(c.id);
          return (
            <Pressable
              key={c.id}
              style={[styles.row, checked && styles.rowActive]}
              onPress={() =>
                setAssignSelected((prev) =>
                  checked ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                )
              }
            >
              <Text style={styles.title}>{c.fullName}</Text>
              <Text style={styles.sub}>{abacusDisplayUsername(c)}</Text>
              <Text style={styles.badge}>
                {c.category} · {c.level}
                {c.className ? ` · Class ${c.className}` : ''}
                {c.teacherName && c.teacherId !== assignTeacher?.id
                  ? ` · assigned to ${c.teacherName}`
                  : ''}{' '}
                · {checked ? 'Assigned' : 'Tap to assign'}
              </Text>
            </Pressable>
          );
        })}
        <SaButton label="Save assignment" onPress={() => void saveAssign()} loading={saving} />
        <SaButton label="Cancel" onPress={() => setAssignTeacher(null)} variant="outline" />
      </View>
    );
  }

  if (selectedSchool) {
    const levelChips = levelsFor(teacherCategory).map((l) => ({ id: l, label: l }));
    const studentLevelChips = levelsFor(studentCategory).map((l) => ({ id: l, label: l }));

    return (
      <View style={styles.wrap}>
        <Pressable onPress={() => setSelectedSchool(null)}>
          <Text style={styles.back}>← All schools</Text>
        </Pressable>
        <View style={styles.schoolHeader}>
          <View style={styles.schoolHeaderText}>
            <Text style={styles.schoolTitle}>{selectedSchool.name}</Text>
            <Text style={styles.schoolSub}>{selectedSchool.schoolCode}</Text>
          </View>
          <View style={styles.rowActions}>
            <SaButton label="Edit" onPress={() => startEditSchool(selectedSchool)} variant="outline" />
            <SaButton label="Delete" onPress={() => removeSchool(selectedSchool)} variant="danger" />
          </View>
        </View>
        <SaSegmentTabs
          tabs={[
            { id: 'teachers', label: `Teachers (${teachers.length})` },
            { id: 'students', label: `Students (${students.length})` },
          ]}
          active={schoolTab}
          onChange={(id) => setSchoolTab(id as SchoolTab)}
        />
        <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

        {schoolTab === 'teachers' ? (
          <>
            {!showTeacherForm ? (
              <View style={styles.toolbar}>
                <SaButton label="+ Add teacher" onPress={openAddTeacher} />
                <SaButton
                  label="Upload CSV"
                  variant="outline"
                  onPress={() => void pickCsv('teachers')}
                  loading={saving}
                />
              </View>
            ) : (
              <SaPanel title={editTeacherId ? 'Edit teacher' : 'New teacher'}>
                {!editTeacherId && teacherSuggestedUsername ? (
                  <Text style={styles.sub}>
                    Suggested: {teacherSuggestedUsername}
                    {selectedSchool ? ` · ${getTeacherUsernameBase(selectedSchool)}…` : ''}
                  </Text>
                ) : null}
                <SaField
                  label="Full name"
                  value={teacherName}
                  onChangeText={setTeacherName}
                  placeholder="Not an email address"
                />
                <SaField
                  label="Username (login)"
                  value={teacherUsername}
                  onChangeText={setTeacherUsername}
                  placeholder={teacherSuggestedUsername || 'Enter username'}
                  autoCapitalize="none"
                />
                <SaField
                  label={editTeacherId ? 'New password (optional)' : 'Password'}
                  value={teacherPassword}
                  onChangeText={setTeacherPassword}
                  secureTextEntry={!showTeacherPassword}
                />
                <SaButton
                  label={showTeacherPassword ? 'Hide password' : 'Show password'}
                  onPress={() => setShowTeacherPassword((p) => !p)}
                  variant="outline"
                />
                <SaField
                  label="Phone (10 digits)"
                  value={teacherPhone}
                  onChangeText={(v) => setTeacherPhone(formatPhoneInputValue(v))}
                  keyboardType="numeric"
                />
                {categoryChips.length ? (
                  <>
                    <Text style={styles.catalogHint}>
                      Assign the highest level reached. Earlier categories and lower levels are
                      included automatically.
                    </Text>
                    <Text style={styles.miniLabel}>Category</Text>
                    <ChipRow items={categoryChips} selected={teacherCategory} onSelect={setTeacherCategory} />
                    <Text style={styles.miniLabel}>Level</Text>
                    <ChipRow items={levelChips} selected={teacherLevel} onSelect={setTeacherLevel} />
                  </>
                ) : null}
                <SaButton label="Save" onPress={() => void saveTeacher()} loading={saving} />
                <SaButton label="Cancel" onPress={resetTeacherForm} variant="outline" />
              </SaPanel>
            )}
            {teachers.map((t) => (
              <View key={t.id} style={styles.row}>
                <Text style={styles.title}>{t.fullName}</Text>
                <Text style={styles.sub}>{abacusDisplayUsername(t)}</Text>
                <Text style={styles.badge}>
                  {t.phone ? `${t.phone} · ` : ''}
                  {t.category} · {t.level}
                </Text>
                <View style={styles.rowActions}>
                  <SaButton label="Assign" onPress={() => void openAssign(t)} variant="outline" />
                  <SaButton label="Edit" onPress={() => startEditTeacher(t)} variant="outline" />
                  <SaButton
                    label="Delete"
                    variant="danger"
                    onPress={() =>
                      Alert.alert('Delete teacher', t.fullName, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () =>
                            void deleteAbacusTeacher(t.id).then(() => loadSchoolDetail(selectedSchool)),
                        },
                      ])
                    }
                  />
                </View>
              </View>
            ))}
          </>
        ) : (
          <>
            {!showStudentForm ? (
              <View style={styles.toolbar}>
                <SaButton label="+ Add student" onPress={openAddStudent} />
                <SaButton
                  label="Upload CSV"
                  variant="outline"
                  onPress={() => void pickCsv('students')}
                  loading={saving}
                />
              </View>
            ) : (
              <SaPanel title={editStudentId ? 'Edit student' : 'New student'}>
                {!editStudentId && studentSuggestedUsername ? (
                  <Text style={styles.sub}>
                    Suggested: {studentSuggestedUsername}
                    {selectedSchool ? ` · ${getStudentUsernameBase(selectedSchool)}…` : ''}
                  </Text>
                ) : null}
                <SaField label="Full name" value={studentName} onChangeText={setStudentName} />
                <SaField
                  label="Username (login)"
                  value={studentUsername}
                  onChangeText={setStudentUsername}
                  placeholder={studentSuggestedUsername || 'Enter username'}
                  autoCapitalize="none"
                />
                <SaField label={editStudentId ? 'New password (optional)' : 'Password'} value={studentPassword} onChangeText={setStudentPassword} secureTextEntry />
                <SaField label="Class" value={studentClass} onChangeText={setStudentClass} />
                {categoryChips.length ? (
                  <>
                    <Text style={styles.catalogHint}>
                      Assign the highest level reached. Earlier categories and lower levels are
                      included automatically.
                    </Text>
                    <Text style={styles.miniLabel}>Category</Text>
                    <ChipRow items={categoryChips} selected={studentCategory} onSelect={setStudentCategory} />
                    <Text style={styles.miniLabel}>Level</Text>
                    <ChipRow items={studentLevelChips} selected={studentLevel} onSelect={setStudentLevel} />
                  </>
                ) : null}
                <SaButton label="Save" onPress={() => void saveStudent()} loading={saving} />
                <SaButton label="Cancel" onPress={resetStudentForm} variant="outline" />
              </SaPanel>
            )}
            {students.map((s) => (
              <View key={s.id} style={styles.row}>
                <Text style={styles.title}>{s.fullName}</Text>
                <Text style={styles.sub}>{abacusDisplayUsername(s)}</Text>
                <Text style={styles.badge}>
                  {s.className ? `Class ${s.className}` : s.level} · {s.category}
                  {s.teacherName ? ` · ${s.teacherName}` : ''}
                </Text>
                <View style={styles.rowActions}>
                  <SaButton label="Edit" onPress={() => startEditStudent(s)} variant="outline" />
                  <SaButton
                    label="Delete"
                    variant="danger"
                    onPress={() =>
                      Alert.alert('Delete student', s.fullName, [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () =>
                            void deleteAbacusStudent(s.id).then(() => loadSchoolDetail(selectedSchool)),
                        },
                      ])
                    }
                  />
                </View>
              </View>
            ))}
          </>
        )}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <SaSegmentTabs
        tabs={[
          { id: 'schools', label: 'Schools' },
          { id: 'catalog', label: 'Catalog' },
        ]}
        active={topTab}
        onChange={(id) => setTopTab(id as TopTab)}
      />
      <SaMessage text={msg} type={msg.includes('fail') || msg.includes('required') ? 'error' : 'ok'} />

      {topTab === 'schools' ? (
        <>
          {!showSchoolForm ? (
            <SaButton
              label="+ Add school"
              onPress={() => {
                resetSchoolForm();
                setShowSchoolForm(true);
              }}
            />
          ) : (
            <SaPanel title={editSchoolId ? 'Edit Abacus school' : 'New Abacus school'}>
              <Text style={styles.catalogHint}>
                {editSchoolId
                  ? 'Update school name and abacus level. School code cannot be changed.'
                  : 'Creates the school and a teacher login with the assigned abacus level ceiling.'}
              </Text>
              <SaField label="School name *" value={schoolName} onChangeText={setSchoolName} />
              {editSchoolId ? (
                <>
                  <Text style={styles.miniLabel}>School code</Text>
                  <Text style={styles.sub}>{schoolCode}</Text>
                </>
              ) : (
                <SaField
                  label="School code *"
                  value={schoolCode}
                  onChangeText={(v) => setSchoolCode(v.toUpperCase())}
                />
              )}
              <Text style={styles.miniLabel}>Abacus category *</Text>
              <ChipRow
                items={categoryChips}
                selected={schoolCategory}
                onSelect={(v) => {
                  setSchoolCategory(v);
                  const first = levelsFor(v)[0] || '';
                  setSchoolLevel(first);
                }}
              />
              <Text style={styles.miniLabel}>Abacus level *</Text>
              <ChipRow
                items={levelsFor(schoolCategory).map((l) => ({ id: l, label: l }))}
                selected={schoolLevel}
                onSelect={setSchoolLevel}
              />
              {!editSchoolId ? (
                <>
                  <SaField
                    label="Teacher login username"
                    value={schoolUsername}
                    onChangeText={setSchoolUsername}
                    autoCapitalize="none"
                    placeholder="e.g. DEMOABStech001"
                  />
                  <Text style={styles.catalogHint}>
                    Use this exact username on the Abacus sign-in screen — not a student ID like
                    DEMOABS00001.
                  </Text>
                  <SaField
                    label="Password *"
                    value={schoolPassword}
                    onChangeText={setSchoolPassword}
                    secureTextEntry={!showSchoolPassword}
                  />
                  <SaButton
                    label={showSchoolPassword ? 'Hide password' : 'Show password'}
                    onPress={() => setShowSchoolPassword((p) => !p)}
                    variant="outline"
                  />
                </>
              ) : null}
              <SaButton
                label={editSchoolId ? 'Update school' : 'Create school'}
                onPress={() => void saveSchool()}
                loading={saving}
              />
              <SaButton
                label="Cancel"
                onPress={() => {
                  setShowSchoolForm(false);
                  resetSchoolForm();
                }}
                variant="outline"
              />
            </SaPanel>
          )}
          <SectionTitle>Abacus schools ({schools.length})</SectionTitle>
          {schools.map((s) => (
            <View key={s.id} style={styles.row}>
              <Pressable onPress={() => openSchool(s)}>
                <Text style={styles.title}>{s.name}</Text>
                <Text style={styles.sub}>{s.schoolCode} · {s.place || '—'}</Text>
                <Text style={styles.badge}>
                  {s.stats?.teachers ?? 0} teachers · {s.stats?.students ?? 0} students
                </Text>
              </Pressable>
              <View style={styles.rowActions}>
                <SaButton label="Edit" onPress={() => startEditSchool(s)} variant="outline" />
                <SaButton label="Delete" onPress={() => removeSchool(s)} variant="danger" />
              </View>
            </View>
          ))}
        </>
      ) : (
        <>
          <SaPanel title="Add category">
            <SaField
              label="Category name"
              value={newCategory}
              onChangeText={setNewCategory}
              placeholder="e.g. Star Juniors or Volumes (VM)"
            />
            <SaButton label="Add category" onPress={() => void addCategory()} loading={saving} />
          </SaPanel>
          <SaPanel title="Add level">
            {categoryChips.length ? (
              <>
                <Text style={styles.miniLabel}>Category</Text>
                <ChipRow items={categoryChips} selected={newLevelCat} onSelect={setNewLevelCat} />
              </>
            ) : null}
            <SaField label="Level name" value={newLevelName} onChangeText={setNewLevelName} />
            <SaButton label="Add level" onPress={() => void addLevel()} loading={saving} />
          </SaPanel>
          <SectionTitle>Catalog</SectionTitle>
          {catalog.map((c) => (
            <View key={c.name} style={styles.row}>
              <Text style={styles.title}>{c.name}</Text>
              <Text style={styles.sub}>{c.levels.join(', ') || 'No levels'}</Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.md },
  back: { color: colors.emerald, fontWeight: '700', marginBottom: 8 },
  schoolTitle: { fontSize: 20, fontWeight: '800', color: colors.navy },
  schoolSub: { color: colors.textMuted, marginBottom: spacing.sm },
  schoolHeader: { marginBottom: spacing.sm },
  schoolHeaderText: { marginBottom: spacing.sm },
  miniLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginTop: 4 },
  catalogHint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  row: {
    marginBottom: 8,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowActive: { borderColor: colors.emerald, backgroundColor: colors.surfaceMint },
  title: { fontWeight: '700', color: colors.text, fontSize: 15 },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badge: { fontSize: 11, color: colors.emerald, fontWeight: '600', marginTop: 4 },
  rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  toolbar: { gap: 8, marginBottom: 8 },
});
