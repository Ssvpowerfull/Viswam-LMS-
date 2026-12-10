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
  const [imageUrl, setImageUrl] = useState('');
  const [imageUrl2, setImageUrl2] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');
  const [opt4, setOpt4] = useState('');
  const [optImg1, setOptImg1] = useState('');
  const [optImg2, setOptImg2] = useState('');
  const [optImg3, setOptImg3] = useState('');
  const [optImg4, setOptImg4] = useState('');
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
    const choice = qType === 'mcq' || qType === 'multiple';
    const optRows = [
      { text: opt1.trim(), image: optImg1.trim() },
      { text: opt2.trim(), image: optImg2.trim() },
      { text: opt3.trim(), image: optImg3.trim() },
      { text: opt4.trim(), image: optImg4.trim() },
    ].filter((row) => row.text || row.image);
    const opts = optRows.map((row, i) => ({
      text: row.text || `Option ${String.fromCharCode(65 + i)}`,
      image: row.image || undefined,
    }));
    const diagrams = [imageUrl.trim(), imageUrl2.trim()].filter(Boolean);
    if ((!qText.trim() && diagrams.length === 0) || (!choice && !written) || (choice && opts.length < 2)) {
      setMsg(written ? 'Question text or a diagram is required' : 'Add question text or a diagram, and at least 2 options');
      return;
    }
    if ((qType === 'integer' || qType === 'fill_blank') && !writtenAnswer.trim()) {
      setMsg('Enter the correct answer');
      return;
    }
    const correctIndexes = qType === 'multiple'
      ? correctOpt.split(/[^0-9]+/).map((n) => Number(n) - 1).filter((n) => n >= 0 && n < opts.length)
      : [Math.max(0, Math.min(opts.length - 1, Number(correctOpt) - 1))];
    setSaving(true);
    setMsg('');
    try {
      await addExamQuestion(id, {
        questionText: qText.trim(),
        questionImage: diagrams[0],
        questionImages: diagrams,
        questionType: qType,
        subject: qSubject,
        marks: Number(marks) || 4,
        negativeMarks: Number(negativeMarks) || 0,
        options: choice
          ? opts.map((opt, i) => ({ ...opt, isCorrect: correctIndexes.includes(i) }))
          : [],
        correctAnswer: written
          ? writtenAnswer.trim()
          : qType === 'multiple'
            ? opts.filter((_, i) => correctIndexes.includes(i)).map((opt) => opt.text)
            : opts[correctIndexes[0]]?.text || opts[0]?.text,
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
            { id: 'mcq', label: 'Choose one' },
            { id: 'multiple', label: 'Multiple' },
            { id: 'fill_blank', label: 'Blank' },
            { id: 'integer', label: 'Numerical' },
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

        <SaField label="Question" value={qText} onChangeText={setQText} multiline placeholder="Write the question" />
        <SaField label="Diagram 1 link (optional)" value={imageUrl} onChangeText={setImageUrl} placeholder="Image address" />
        <SaField label="Diagram 2 link (optional)" value={imageUrl2} onChangeText={setImageUrl2} placeholder="Second diagram" />
        {qType === 'mcq' || qType === 'multiple' ? (
          <>
            <Text style={styles.label}>Options</Text>
            <SaField label="Option 1" value={opt1} onChangeText={setOpt1} />
            <SaField label="Option 1 image link" value={optImg1} onChangeText={setOptImg1} placeholder="Optional" />
            <SaField label="Option 2" value={opt2} onChangeText={setOpt2} />
            <SaField label="Option 2 image link" value={optImg2} onChangeText={setOptImg2} placeholder="Optional" />
            <SaField label="Option 3" value={opt3} onChangeText={setOpt3} />
            <SaField label="Option 3 image link" value={optImg3} onChangeText={setOptImg3} placeholder="Optional" />
            <SaField label="Option 4" value={opt4} onChangeText={setOpt4} />
            <SaField label="Option 4 image link" value={optImg4} onChangeText={setOptImg4} placeholder="Optional" />
            <SaField
              label={qType === 'multiple' ? 'Correct options (example 1,3)' : 'Correct option (1-4)'}
              value={correctOpt}
              onChangeText={setCorrectOpt}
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
