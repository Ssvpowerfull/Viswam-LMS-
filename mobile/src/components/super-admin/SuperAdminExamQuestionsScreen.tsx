import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import {
  bulkUploadExamQuestions,
  deleteExamQuestion,
  fetchExamQuestions,
  fetchSuperAdminExam,
  type Exam,
  type ExamQuestion,
  type ExamSubject,
} from '@/src/lib/exam-api';
import { EXAM_SUBJECTS } from '@/src/lib/exam-constants';
import { normalizeQuestionOptions } from '@/src/lib/exam-question-display';
import { downloadExamQuestionsCsvTemplate } from '@/src/lib/exam-questions-csv';
import { pickSpreadsheetFile } from '@/src/lib/upload-csv-native';
import { colors, radius, spacing } from '@/src/theme';

type Params = { examId?: string };

function StatBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

export function SuperAdminExamQuestionsScreen() {
  const router = useRouter();
  const { examId } = useLocalSearchParams<Params>();
  const id = String(examId || '');

  const [loading, setLoading] = useState(true);
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [msg, setMsg] = useState('');
  const [uploading, setUploading] = useState(false);
  const [csvImportSubjects, setCsvImportSubjects] = useState<ExamSubject[]>([]);

  const examSubjectList = useMemo((): ExamSubject[] => {
    if (!exam) return [];
    if (exam.subjects?.length) return exam.subjects;
    if (exam.subject) return [exam.subject as ExamSubject];
    return ['maths'];
  }, [exam]);

  useEffect(() => {
    if (examSubjectList.length === 1) {
      setCsvImportSubjects(examSubjectList);
    } else {
      setCsvImportSubjects([]);
    }
  }, [examSubjectList]);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setLoadError('');
    try {
      const [examRow, qs] = await Promise.all([fetchSuperAdminExam(id), fetchExamQuestions(id)]);
      setExam(examRow);
      setQuestions(qs);
    } catch (e) {
      setLoadError(loadErrorMessage(e, 'this exam'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const openEdit = () => {
    router.push({
      pathname: '/super-admin/exams/[examId]/edit',
      params: { examId: id },
    });
  };

  const openAddQuestion = () => {
    router.push({
      pathname: '/super-admin/exams/[examId]/add-question',
      params: { examId: id, examTitle: exam?.title ?? 'Exam' },
    });
  };

  const onBulkUpload = async () => {
    if (csvImportSubjects.length === 0) {
      setMsg('Select at least one subject to import from CSV.');
      return;
    }
    try {
      const file = await pickSpreadsheetFile();
      if (!file) return;
      setUploading(true);
      setMsg('');
      const result = await bulkUploadExamQuestions(id, file, {
        importSubjects: csvImportSubjects,
      });
      await load();
      const imported = result.created ?? result.count ?? 0;
      const skipped =
        result.skippedSubjects && result.skippedSubjects > 0
          ? `\n\n${result.skippedSubjects} row(s) skipped (subject not selected).`
          : '';
      const errorLines =
        result.errors && result.errors.length > 0
          ? `\n\nSkipped:\n${result.errors.slice(0, 5).join('\n')}`
          : '';
      setMsg(`Imported ${imported} question(s) (${csvImportSubjects.join(', ')})${skipped}${errorLines}`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const toggleCsvImportSubject = (subject: ExamSubject) => {
    setCsvImportSubjects((prev) => {
      const set = new Set(prev);
      if (set.has(subject)) set.delete(subject);
      else set.add(subject);
      const next = [...set] as ExamSubject[];
      return next.length ? next : prev;
    });
  };

  if (!id) {
    return (
      <SuperAdminPageShell title="Questions" subtitle="Exam not found" showBack>
        <Text style={styles.hint}>Invalid exam link.</Text>
      </SuperAdminPageShell>
    );
  }

  if (loading && !exam) return <LoadingView label="Loading questions…" />;

  return (
    <SuperAdminPageShell
      title={exam ? `Questions - ${exam.title}` : 'Questions'}
      subtitle="Add manually or upload CSV / XLSX"
      badge="Exams"
      showBack
    >
      <View style={styles.wrap}>
        {msg ? <SaMessage text={msg} /> : null}

        {examSubjectList.length > 0 ? (
          <View style={styles.subjectBlock}>
            <Text style={styles.subjectLabel}>Step 1 - select subject(s) for CSV import</Text>
            <View style={styles.subjectRow}>
              {examSubjectList.map((sub) => {
                const active = csvImportSubjects.includes(sub);
                const label = EXAM_SUBJECTS.find((s) => s.value === sub)?.label ?? sub;
                return (
                  <Pressable
                    key={sub}
                    style={[styles.subjectChip, active && styles.subjectChipActive]}
                    onPress={() => toggleCsvImportSubject(sub)}
                  >
                    <Text style={[styles.subjectChipText, active && styles.subjectChipTextActive]}>
                      {label}
                      {active ? ' ✓' : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.hint}>
              {csvImportSubjects.length === 0
                ? 'Select subject(s), then upload. Other CSV rows are skipped.'
                : `Will import only: ${csvImportSubjects.join(', ')}`}
            </Text>
          </View>
        ) : null}

        <View style={styles.actions}>
          <SaButton label="Add question" onPress={openAddQuestion} />
          <SaButton label="Edit exam" variant="outline" onPress={openEdit} />
          <SaButton
            label="CSV template"
            variant="outline"
            onPress={() => {
              void downloadExamQuestionsCsvTemplate().catch((e) => {
                Alert.alert(
                  'Could not download template',
                  e instanceof Error ? e.message : 'Try again.',
                );
              });
            }}
          />
          <SaButton
            label="Upload CSV / XLSX"
            variant="outline"
            onPress={() => void onBulkUpload()}
            loading={uploading}
          />
        </View>

        {exam ? (
          <View style={styles.statsRow}>
            <StatBox label="Duration" value={`${exam.duration} min`} />
            <StatBox label="Questions" value={String(questions.length)} />
            <StatBox label="Attempts" value={String(exam.maxAttempts)} />
            <StatBox label="Marks" value={String(exam.totalMarks)} />
          </View>
        ) : null}

        <Text style={styles.section}>All questions ({questions.length})</Text>
        {loadError ? (
          <LoadErrorView message={loadError} onRetry={() => void load()} />
        ) : questions.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No questions yet</Text>
            <Text style={styles.hint}>Tap Add question or upload a filled CSV template.</Text>
          </View>
        ) : (
          questions.map((q, i) => {
            const displayOptions =
              q.questionType !== 'integer'
                ? normalizeQuestionOptions(q.options, q.correctAnswer)
                : [];
            return (
            <View key={q._id} style={styles.qCard}>
              <Text style={styles.qBadge}>
                Q{i + 1} · {q.questionType} · {q.subject || 'general'} · {q.marks}m
              </Text>
              <Text style={styles.qText}>{q.questionText}</Text>
              {displayOptions.length > 0 ? (
                <View style={styles.optionsBlock}>
                  {displayOptions.map((opt) => (
                    <Text
                      key={opt.label}
                      style={[styles.optionLine, opt.isCorrect && styles.optionCorrect]}
                    >
                      {opt.label}. {opt.text}
                      {opt.isCorrect ? ' ✓' : ''}
                    </Text>
                  ))}
                </View>
              ) : q.questionType !== 'integer' ? (
                <Text style={styles.missingOptions}>No options stored for this question.</Text>
              ) : null}
              <Pressable
                onPress={() => {
                  Alert.alert('Delete question?', '', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => {
                        void deleteExamQuestion(id, q._id).then(() => load());
                      },
                    },
                  ]);
                }}
              >
                <Text style={styles.danger}>Remove</Text>
              </Pressable>
            </View>
          );
          })
        )}

        <Text style={styles.hint}>PDF (AI) bulk import is available on web and desktop.</Text>
      </View>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing['4'], paddingBottom: spacing['8'], gap: spacing['3'] },
  actions: { gap: spacing['2'] },
  subjectBlock: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 8,
  },
  subjectLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  subjectRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subjectChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  subjectChipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  subjectChipText: { fontSize: 12, fontWeight: '700', color: colors.text },
  subjectChipTextActive: { color: '#fff' },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['2'] },
  statBox: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  statLabel: { fontSize: 11, color: colors.textMuted, fontWeight: '600' },
  statValue: { fontSize: 16, fontWeight: '800', color: colors.navy, marginTop: 4 },
  section: { fontSize: 16, fontWeight: '800', color: colors.navy, marginTop: 4 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  emptyBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing['5'],
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  qCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  qBadge: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  qText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  optionsBlock: { marginTop: 4, gap: 4 },
  optionLine: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  optionCorrect: { color: colors.emerald, fontWeight: '700' },
  missingOptions: { fontSize: 12, color: '#b45309', fontStyle: 'italic' },
  danger: { color: '#dc2626', fontWeight: '700', fontSize: 13, marginTop: 4 },
});
