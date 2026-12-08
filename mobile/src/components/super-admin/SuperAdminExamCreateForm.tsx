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
  targetSchools: string[];
};

function schoolLabel(s: SchoolAdmin) {
  return s.schoolName || s.name || s.email || 'School';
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
    isSchoolSpecific: form.isSchoolSpecific,
    targetSchools: form.isSchoolSpecific ? form.targetSchools : [],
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
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);

  useEffect(() => {
    void fetchSchoolAdmins()
      .then(setSchools)
      .catch(() => {});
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
    return schools.filter((s) => schoolLabel(s).toLowerCase().includes(q));
  }, [schools, schoolSearch]);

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
    if (form.isSchoolSpecific && form.targetSchools.length === 0) {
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

          <Pressable
            style={styles.toggleRow}
            onPress={() => setForm((f) => ({ ...f, isSchoolSpecific: !f.isSchoolSpecific }))}
          >
            <Ionicons
              name={form.isSchoolSpecific ? 'checkbox' : 'square-outline'}
              size={22}
              color={form.isSchoolSpecific ? colors.emerald : colors.textMuted}
            />
            <Text style={styles.toggleText}>Assign to specific schools only</Text>
          </Pressable>

          {form.isSchoolSpecific ? (
            <View style={styles.schoolBlock}>
              <View style={styles.searchWrap}>
                <Ionicons name="search-outline" size={18} color={colors.textMuted} style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  value={schoolSearch}
                  onChangeText={setSchoolSearch}
                  placeholder="Search schools by name or email…"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <Text style={styles.hint}>
                {filteredSchools.length} of {schools.length} schools
                {form.targetSchools.length ? ` · ${form.targetSchools.length} selected` : ''}
              </Text>
              {filteredSchools.length === 0 ? (
                <Text style={styles.hint}>
                  {schoolSearch.trim() ? 'No schools match your search.' : 'No schools available.'}
                </Text>
              ) : (
                filteredSchools.map((s) => {
                  const active = form.targetSchools.includes(s._id);
                  return (
                    <Pressable key={s._id} style={styles.schoolRow} onPress={() => toggleSchool(s._id)}>
                      <Ionicons
                        name={active ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={active ? colors.emerald : colors.textMuted}
                      />
                      <Text style={styles.schoolName}>{schoolLabel(s)}</Text>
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
