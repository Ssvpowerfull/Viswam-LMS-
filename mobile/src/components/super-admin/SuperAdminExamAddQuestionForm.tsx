import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { ChipRow, SaButton, SaField, SaMessage } from '@/src/components/super-admin/form-ui';
import { EXAM_SUBJECTS, type ExamSubject } from '@/src/lib/exam-constants';
import { addExamQuestion, type QuestionType } from '@/src/lib/exam-api';
import { colors, spacing } from '@/src/theme';

type Params = { examId?: string; examTitle?: string };

export function SuperAdminExamAddQuestionForm() {
  const router = useRouter();
  const { examId, examTitle } = useLocalSearchParams<Params>();
  const id = String(examId || '');

  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [qText, setQText] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');
  const [opt4, setOpt4] = useState('');
  const [correctOpt, setCorrectOpt] = useState('1');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [writtenAnswer, setWrittenAnswer] = useState('');
  const [qSubject, setQSubject] = useState<ExamSubject>('maths');
  const [marks, setMarks] = useState('4');
  const [negativeMarks, setNegativeMarks] = useState('1');

  const onSave = async () => {
    if (!id) {
      setMsg('Exam not found');
      return;
    }
    const written = qType === 'integer' || qType === 'fill_blank' || qType === 'descriptive';
    const opts = [opt1, opt2, opt3, opt4].map((o) => o.trim()).filter(Boolean);
    if (!qText.trim() || (!written && opts.length < 2)) {
      setMsg(written ? 'Question text is required' : 'Question text and at least 2 options required');
      return;
    }
    if ((qType === 'integer' || qType === 'fill_blank') && !writtenAnswer.trim()) {
      setMsg('Enter the correct answer');
      return;
    }
    const ci = Math.max(0, Math.min(opts.length - 1, Number(correctOpt) - 1));
    setSaving(true);
    setMsg('');
    try {
      await addExamQuestion(id, {
        questionText: qText.trim(),
        questionType: qType,
        subject: qSubject,
        marks: Number(marks) || 4,
        negativeMarks: Number(negativeMarks) || 0,
        options: written ? [] : opts.map((text, i) => ({ text, isCorrect: i === ci })),
        correctAnswer: written ? writtenAnswer.trim() : opts[ci],
      });
      router.back();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Add question failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SuperAdminPageShell
      title="Add question"
      subtitle={examTitle ? `For ${examTitle}` : 'Manual MCQ entry'}
      badge="Questions"
      showBack
    >
      <View style={styles.wrap}>
        {msg ? <SaMessage text={msg} /> : null}

        <Text style={styles.label}>Type</Text>
        <ChipRow
          items={[
            { id: 'mcq', label: 'MCQ' },
            { id: 'integer', label: 'Numerical' },
            { id: 'fill_blank', label: 'Fill blank' },
            { id: 'descriptive', label: 'Descriptive' },
          ]}
          selected={qType}
          onSelect={(v) => setQType(v as QuestionType)}
        />

        <Text style={styles.label}>Subject</Text>
        <ChipRow
          items={EXAM_SUBJECTS.map((s) => ({ id: s.value, label: s.label }))}
          selected={qSubject}
          onSelect={(v) => setQSubject(v as ExamSubject)}
        />

        <SaField label="Question text" value={qText} onChangeText={setQText} multiline placeholder="Enter question. You can describe a diagram, table, or formula here, and attach the paper from the computer." />
        {qType === 'mcq' ? (
          <>
            <SaField label="Option 1" value={opt1} onChangeText={setOpt1} />
            <SaField label="Option 2" value={opt2} onChangeText={setOpt2} />
            <SaField label="Option 3" value={opt3} onChangeText={setOpt3} />
            <SaField label="Option 4" value={opt4} onChangeText={setOpt4} />
            <SaField
              label="Correct option (1-4)"
              value={correctOpt}
              onChangeText={setCorrectOpt}
              keyboardType="numeric"
            />
          </>
        ) : qType === 'descriptive' ? (
          <Text style={styles.label}>Marked by an admin after the exam</Text>
        ) : (
          <SaField
            label={qType === 'fill_blank' ? 'Correct answer' : 'Correct numerical answer'}
            value={writtenAnswer}
            onChangeText={setWrittenAnswer}
          />
        )}
        <SaField label="Marks" value={marks} onChangeText={setMarks} keyboardType="numeric" />
        <SaField label="Negative marks" value={negativeMarks} onChangeText={setNegativeMarks} keyboardType="numeric" />

        <SaButton label="Save question" onPress={() => void onSave()} loading={saving} />
        <SaButton label="Cancel" variant="outline" onPress={() => router.back()} disabled={saving} />
      </View>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['8'],
    gap: spacing['2'],
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    marginTop: 4,
    textTransform: 'uppercase',
  },
});
