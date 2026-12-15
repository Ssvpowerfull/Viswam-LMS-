import { loadErrorMessage } from '@/src/lib/http-error';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import {
  ChipRow,
  MultiChipRow,
  SaButton,
  SaField,
  SaMessage,
} from '@/src/components/super-admin/form-ui';
import {
  EXAM_TYPES,
  formatExamDatetime,
  parseExamDatetime,
  type ExamSubject,
  type ExamType,
} from '@/src/lib/exam-constants';
import { createExam, examSubjectKey, fetchSuperAdminExam, updateExam, type Exam } from '@/src/lib/exam-api';
import {
  fetchProducts,
  getProductClassNumbers,
  getSubjectsForClass,
  type Product,
} from '@/src/lib/super-admin/products';
import { fetchSchoolAdmins, type SchoolAdmin } from '@/src/lib/super-admin/admins';
import { colors, radius, spacing } from '@/src/theme';

type ExamFormState = {
  title: string;
  description: string;
  examType: ExamType;
  productCode: string;
  assignedClasses: string[];
  subjects: ExamSubject[];
  duration: string;
  maxAttempts: string;
  totalQuestions: string;
  totalMarks: string;
  instructions: string;
  startDate: string;
  endDate: string;
  isSchoolSpecific: boolean;
  audienceMode: 'all' | 'state' | 'zone' | 'schools';
  targetStates: string[];
  targetZones: string[];
  targetSchools: string[];
};

function schoolLabel(s: SchoolAdmin) {
  return s.schoolName || s.name || s.email || 'School';
}

function schoolState(s: SchoolAdmin) {
  return (s.schoolDetails?.state || s.state || '').trim();
}

function schoolZone(s: SchoolAdmin) {
  return (s.schoolDetails?.area || s.schoolDetails?.district || '').trim();
}

function schoolZoneLabels(s: SchoolAdmin) {
  return [s.schoolDetails?.area, s.schoolDetails?.district]
    .map((value) => (value || '').trim())
    .filter(Boolean);
}

function uniqueLabels(values: string[]) {
  const seen = new Map<string, string>();
  values.forEach((value) => {
    const label = value.trim();
    if (!label) return;
    const key = label.toLowerCase();
    if (!seen.has(key)) seen.set(key, label);
  });
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

function defaultCreateForm(): ExamFormState {
  const now = new Date();
  const end = new Date(now.getTime() + 7 * 86400000);
  return {
    title: '',
    description: '',
    examType: 'weekend',
    productCode: '',
    assignedClasses: [],
    subjects: [],
    duration: '60',
    maxAttempts: '1',
    totalQuestions: '0',
    totalMarks: '0',
    instructions: '',
    startDate: formatExamDatetime(now),
    endDate: formatExamDatetime(end),
    isSchoolSpecific: false,
    audienceMode: 'all',
    targetStates: [],
    targetZones: [],
    targetSchools: [],
  };
}

function examToForm(exam: Exam): ExamFormState {
  const assignedClasses =
    exam.assignedClasses?.length
      ? exam.assignedClasses.map(String)
      : exam.classNumber
        ? [String(exam.classNumber)]
        : ['10'];
  const subjects: ExamSubject[] =
    exam.subjects?.length
      ? (exam.subjects as ExamSubject[])
      : exam.subject
        ? [exam.subject as ExamSubject]
        : ['maths'];

  return {
    title: exam.title,
    description: exam.description || '',
    examType: exam.examType,
    productCode: exam.productCode || '',
    assignedClasses,
    subjects,
    duration: String(exam.duration ?? 60),
    maxAttempts: String(exam.maxAttempts ?? 1),
    totalQuestions: String(exam.totalQuestions ?? 0),
    totalMarks: String(exam.totalMarks ?? 0),
    instructions: exam.instructions || '',
    startDate: formatExamDatetime(new Date(exam.startDate)),
    endDate: formatExamDatetime(new Date(exam.endDate)),
    isSchoolSpecific: Boolean(exam.isSchoolSpecific),
    audienceMode: exam.audienceMode || (exam.isSchoolSpecific ? 'schools' : 'all'),
    targetStates: exam.targetStates || [],
    targetZones: exam.targetZones || [],
    targetSchools: (exam.targetSchools || []).map((s) =>
      typeof s === 'string' ? s : String(s._id),
    ),
  };
}

function buildPayload(form: ExamFormState) {
  return {
    title: form.title.trim(),
    description: form.description.trim() || undefined,
    examType: form.examType,
    productCode: form.productCode,
    assignedClasses: form.assignedClasses,
    subjects: form.subjects,
    maxAttempts: Number(form.maxAttempts) || 1,
    duration: Number(form.duration) || 60,
    totalQuestions: Number(form.totalQuestions) || 0,
    totalMarks: Number(form.totalMarks) || 0,
    instructions: form.instructions.trim() || undefined,
    startDate: parseExamDatetime(form.startDate),
    endDate: parseExamDatetime(form.endDate),
    board: 'CBSE',
    isSchoolSpecific: form.audienceMode !== 'all',
    audienceMode: form.audienceMode,
    targetStates: form.audienceMode === 'state' ? form.targetStates : [],
    targetZones: form.audienceMode === 'zone' ? form.targetZones : [],
    targetSchools: form.audienceMode === 'schools' ? form.targetSchools : [],
    classNumber: form.assignedClasses[0],
    subject: form.subjects[0],
  };
}

type Props = {
  examId?: string;
};

export function SuperAdminExamForm({ examId }: Props) {
  const router = useRouter();
  const isEdit = Boolean(examId);
  const [form, setForm] = useState<ExamFormState>(defaultCreateForm);
  const [products, setProducts] = useState<Product[]>([]);
  const [schools, setSchools] = useState<SchoolAdmin[]>([]);
  const [schoolSearch, setSchoolSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [schoolsError, setSchoolsError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);

  useEffect(() => {
    void fetchSchoolAdmins()
      .then(setSchools)
      .catch((err) => setSchoolsError(loadErrorMessage(err, 'schools')));
    void fetchProducts()
      .then((list) => setProducts(list))
      .catch(() => {});
  }, []);

  const selectedProduct = products.find((p) => p.code === form.productCode) || null;
  const classOptions = getProductClassNumbers(selectedProduct);
  const subjectOptions = useMemo(() => {
    const labels = new Map<string, string>();
    const slots = form.assignedClasses.length ? form.assignedClasses : classOptions;
    for (const cls of slots) {
      for (const name of getSubjectsForClass(selectedProduct, cls)) {
        const key = examSubjectKey(name);
        if (key && !labels.has(key)) labels.set(key, name);
      }
    }
    return [...labels.entries()].map(([key, label]) => ({ id: key, label }));
  }, [selectedProduct, form.assignedClasses, classOptions]);

  const chooseProduct = (code: string) => {
    const product = products.find((p) => p.code === code) || null;
    const classes = getProductClassNumbers(product);
    const first = classes[0] ? [classes[0]] : [];
    const names = first.flatMap((cls) => getSubjectsForClass(product, cls));
    const firstSubject = names.map(examSubjectKey).find(Boolean);
    setForm((f) => ({
      ...f,
      productCode: code,
      assignedClasses: first,
      subjects: firstSubject ? [firstSubject] : [],
    }));
  };

  useEffect(() => {
    if (!examId) return;
    setLoading(true);
    void fetchSuperAdminExam(examId)
      .then((exam) => {
        if (exam) setForm(examToForm(exam));
        else setMsg('Exam not found');
      })
      .catch((e) => setMsg(e instanceof Error ? e.message : 'Failed to load exam'))
      .finally(() => setLoading(false));
  }, [examId]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter((s) =>
      `${schoolLabel(s)} ${schoolState(s)} ${schoolZone(s)}`.toLowerCase().includes(q),
    );
  }, [schools, schoolSearch]);

  const stateOptions = useMemo(
    () => uniqueLabels(schools.map(schoolState)),
    [schools],
  );
  const zoneOptions = useMemo(
    () => uniqueLabels(schools.flatMap(schoolZoneLabels)),
    [schools],
  );

  const toggleClass = (cls: string) => {
    setForm((f) => {
      const set = new Set(f.assignedClasses);
      if (set.has(cls)) set.delete(cls);
      else set.add(cls);
      const assignedClasses = [...set];
      const product = products.find((p) => p.code === f.productCode) || null;
      const allowed = new Set(
        assignedClasses.flatMap((slot) => getSubjectsForClass(product, slot).map(examSubjectKey)).filter(Boolean),
      );
      const subjects = f.subjects.filter((s) => allowed.has(s));
      const fallback = [...allowed][0];
      return {
        ...f,
        assignedClasses,
        subjects: subjects.length ? subjects : fallback ? [fallback] : [],
      };
    });
  };

  const toggleSubject = (sub: ExamSubject) => {
    setForm((f) => {
      const set = new Set(f.subjects);
      if (set.has(sub)) set.delete(sub);
      else set.add(sub);
      const next = [...set];
      return { ...f, subjects: next.length ? next : [sub] };
    });
  };

  const togglePlace = (key: 'targetStates' | 'targetZones', label: string) => {
    setForm((f) => {
      const current = f[key];
      const exists = current.some((item) => item.toLowerCase() === label.toLowerCase());
      return {
        ...f,
        [key]: exists
          ? current.filter((item) => item.toLowerCase() !== label.toLowerCase())
          : [...current, label],
      };
    });
  };

  const toggleSchool = (id: string) => {
    setForm((f) => {
      const set = new Set(f.targetSchools);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...f, targetSchools: [...set] };
    });
  };

  const onSave = async () => {
    if (!form.title.trim()) {
      setMsg('Title is required');
      return;
    }
    if (!form.productCode) {
      setMsg('Select a product');
      return;
    }
    if (!form.assignedClasses.length || !form.subjects.length) {
      setMsg('Select a class and a subject');
      return;
    }
    if (form.audienceMode === 'state' && form.targetStates.length === 0) {
      setMsg('Select at least one state');
      return;
    }
    if (form.audienceMode === 'zone' && form.targetZones.length === 0) {
      setMsg('Select at least one zone');
      return;
    }
    if (form.audienceMode === 'schools' && form.targetSchools.length === 0) {
      setMsg('Select at least one school');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      const payload = buildPayload(form);
      if (isEdit && examId) {
        await updateExam(examId, payload);
      } else {
        await createExam(payload);
      }
      router.back();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : isEdit ? 'Update failed' : 'Create failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SuperAdminPageShell
      title={isEdit ? 'Edit exam' : 'Create exam'}
      subtitle={
        isEdit
          ? 'Update schedule, classes, subjects, and school access'
          : 'Set schedule, classes, subjects, and school access'
      }
      badge={isEdit ? 'Edit' : 'New'}
      showBack
    >
      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.navy} />
          <Text style={styles.hint}>Loading exam…</Text>
        </View>
      ) : (
        <View style={styles.wrap}>
          {msg ? <SaMessage text={msg} /> : null}

          <SaField
            label="Exam title"
            value={form.title}
            onChangeText={(title) => setForm((f) => ({ ...f, title }))}
            placeholder="Weekend test"
          />
          <SaField
            label="Description (optional)"
            value={form.description}
            onChangeText={(description) => setForm((f) => ({ ...f, description }))}
            multiline
          />

          <Text style={styles.label}>Exam type</Text>
          <ChipRow
            items={EXAM_TYPES.map((t) => ({ id: t.value, label: t.label }))}
            selected={form.examType}
            onSelect={(examType) => setForm((f) => ({ ...f, examType: examType as ExamType }))}
          />

          <Text style={styles.label}>Product</Text>
          <ChipRow
            items={products.map((p) => ({ id: p.code, label: p.name }))}
            selected={form.productCode}
            onSelect={chooseProduct}
          />

          <Text style={styles.label}>Classes</Text>
          {classOptions.length === 0 ? (
            <Text style={styles.hint}>Select a product to see its classes.</Text>
          ) : (
            <MultiChipRow
              items={classOptions.map((c) => ({ id: c, label: `Class ${c}` }))}
              selectedIds={form.assignedClasses}
              onToggle={toggleClass}
            />
          )}

          <Text style={styles.label}>Subjects</Text>
          {subjectOptions.length === 0 ? (
            <Text style={styles.hint}>Select a class to see its subjects.</Text>
          ) : (
            <MultiChipRow
              items={subjectOptions}
              selectedIds={form.subjects}
              onToggle={(id) => toggleSubject(id as ExamSubject)}
            />
          )}

          <SaField
            label="Duration in minutes"
            value={form.duration}
            onChangeText={(duration) => setForm((f) => ({ ...f, duration }))}
            keyboardType="numeric"
          />
          <SaField
            label="Max attempts"
            value={form.maxAttempts}
            onChangeText={(maxAttempts) => setForm((f) => ({ ...f, maxAttempts }))}
            keyboardType="numeric"
          />
          <SaField
            label="Total questions (planned)"
            value={form.totalQuestions}
            onChangeText={(totalQuestions) => setForm((f) => ({ ...f, totalQuestions }))}
            keyboardType="numeric"
          />
          <SaField
            label="Total marks"
            value={form.totalMarks}
            onChangeText={(totalMarks) => setForm((f) => ({ ...f, totalMarks }))}
            keyboardType="numeric"
          />
          <SaField
            label="Start date and time (YYYY-MM-DD HH:mm)"
            value={form.startDate}
            onChangeText={(startDate) => setForm((f) => ({ ...f, startDate }))}
            placeholder="2026-06-28 10:00"
          />
          <SaField
            label="End (YYYY-MM-DD HH:mm)"
            value={form.endDate}
            onChangeText={(endDate) => setForm((f) => ({ ...f, endDate }))}
            placeholder="2026-07-05 18:00"
          />
          <SaField
            label="Instructions (optional)"
            value={form.instructions}
            onChangeText={(instructions) => setForm((f) => ({ ...f, instructions }))}
            multiline
          />

          <Text style={styles.sectionLabel}>Send exam to</Text>
          <ChipRow
            items={[
              { id: 'all', label: 'All schools' },
              { id: 'state', label: 'State' },
              { id: 'zone', label: 'Zone' },
              { id: 'schools', label: 'Schools' },
            ]}
            selected={form.audienceMode}
            onSelect={(id) =>
              setForm((f) => ({
                ...f,
                audienceMode: id as ExamFormState['audienceMode'],
                isSchoolSpecific: id !== 'all',
              }))
            }
          />
          <Text style={styles.hint}>
            Zone lists every zone and district saved on a school. Pick a state, a zone, or one or more schools.
          </Text>

          {form.audienceMode === 'state' ? (
            stateOptions.length ? (
              <MultiChipRow
                items={stateOptions.map((label) => ({ id: label, label }))}
                selectedIds={form.targetStates}
                onToggle={(id) => togglePlace('targetStates', id)}
              />
            ) : (
              <Text style={styles.hint}>No school states yet.</Text>
            )
          ) : null}

          {form.audienceMode === 'zone' ? (
            zoneOptions.length ? (
              <MultiChipRow
                items={zoneOptions.map((label) => ({ id: label, label }))}
                selectedIds={form.targetZones}
                onToggle={(id) => togglePlace('targetZones', id)}
              />
            ) : (
              <Text style={styles.hint}>No zones yet. Add a zone when creating a school.</Text>
            )
          ) : null}

          {form.audienceMode === 'schools' ? (
            <View style={styles.schoolBlock}>
              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={18} color={colors.textMuted} style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  value={schoolSearch}
                  onChangeText={setSchoolSearch}
                  placeholder="Search schools by name, zone, or state…"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <View style={styles.schoolMetaRow}>
                <Text style={styles.hint}>
                  {filteredSchools.length} of {schools.length} schools
                  {form.targetSchools.length ? ` · ${form.targetSchools.length} selected` : ''}
                </Text>
                <Pressable
                  onPress={() => {
                    setForm((f) => {
                      const visible = filteredSchools.map((s) => s._id);
                      const selected = new Set(f.targetSchools);
                      const allVisible = visible.length > 0 && visible.every((id) => selected.has(id));
                      if (allVisible) visible.forEach((id) => selected.delete(id));
                      else visible.forEach((id) => selected.add(id));
                      return { ...f, targetSchools: [...selected] };
                    });
                  }}
                >
                  <Text style={styles.selectShown}>
                    {filteredSchools.length > 0 && filteredSchools.every((s) => form.targetSchools.includes(s._id))
                      ? 'Clear shown'
                      : 'Select shown'}
                  </Text>
                </Pressable>
              </View>
              {schoolsError ? (
                <Text style={[styles.hint, { color: '#b91c1c' }]} accessibilityLiveRegion="polite">
                  {schoolsError} Close and reopen this form to retry.
                </Text>
              ) : filteredSchools.length === 0 ? (
                <Text style={styles.hint}>
                  {schoolSearch.trim() ? 'No schools match your search.' : 'No schools available.'}
                </Text>
              ) : (
                filteredSchools.map((s) => {
                  const active = form.targetSchools.includes(s._id);
                  const place = [schoolZone(s), schoolState(s)].filter(Boolean).join(' · ');
                  return (
                    <Pressable key={s._id} style={styles.schoolRow} onPress={() => toggleSchool(s._id)}>
                      <Ionicons
                        name={active ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={active ? colors.emerald : colors.textMuted}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.schoolName}>{schoolLabel(s)}</Text>
                        {place ? <Text style={styles.hint}>{place}</Text> : null}
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>
          ) : null}

          <SaButton
            label={isEdit ? 'Save changes' : 'Create exam'}
            onPress={() => void onSave()}
            loading={saving}
          />
          <SaButton label="Cancel" variant="outline" onPress={() => router.back()} disabled={saving} />
        </View>
      )}
    </SuperAdminPageShell>
  );
}

/** @deprecated Use SuperAdminExamForm */
export function SuperAdminExamCreateForm() {
  return <SuperAdminExamForm />;
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['8'],
    gap: spacing['2'],
  },
  loadingWrap: {
    paddingVertical: spacing['8'],
    alignItems: 'center',
    gap: spacing['3'],
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginTop: 4,
    textTransform: 'uppercase',
  },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: 4 },
  schoolMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  selectShown: { fontSize: 12, fontWeight: '700', color: colors.emerald },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  toggleText: { flex: 1, fontSize: 14, color: colors.text, fontWeight: '600' },
  schoolBlock: { gap: 8, marginTop: 4 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  searchIcon: { marginRight: 6 },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  schoolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  schoolName: { flex: 1, fontSize: 14, color: colors.text },
});
