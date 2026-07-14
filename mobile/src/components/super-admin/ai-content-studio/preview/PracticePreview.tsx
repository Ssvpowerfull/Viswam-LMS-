import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';
import { spacing } from '@/src/theme';
import {
  formatCorrectAnswer,
  normalizeQaType,
  QA_DIFFICULTY_COLORS,
  QA_QUESTION_TYPES,
  qaTypeLabel,
  type SmartQaContent,
  type SmartQaQuestion,
} from '@/src/lib/smart-qa-types';
import { BodyText, FilterChipRow, InfoPanel, PreviewHero, type PreviewMeta } from './PreviewShared';

function McqOptions({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.options)) return null;
  return (
    <View style={styles.optionsList}>
      {q.options.map((opt, oi) => {
        const correct =
          opt === q.correctAnswer || (Array.isArray(q.correctAnswer) && q.correctAnswer.includes(opt));
        return (
          <View key={`${opt}-${oi}`} style={[styles.optionRow, correct && styles.optionRowCorrect]}>
            <View style={[styles.optionLetter, correct && styles.optionLetterCorrect]}>
              <DsText variant="caption" style={{ fontWeight: '800', color: correct ? '#fff' : Colors.textSecondary }}>
                {String.fromCharCode(65 + oi)}
              </DsText>
            </View>
            <DsText variant="body" style={{ flex: 1, lineHeight: 22, fontWeight: correct ? '700' : '400' }}>
              {opt}
            </DsText>
            {correct ? <Ionicons name="checkmark-circle" size={20} color={Colors.success} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function TrueFalseOptions({ q }: { q: SmartQaQuestion }) {
  return (
    <View style={styles.tfRow}>
      {['True', 'False'].map((opt) => {
        const selected = String(q.correctAnswer).toLowerCase() === opt.toLowerCase();
        return (
          <View key={opt} style={[styles.tfTile, selected && styles.tfTileSelected]}>
            <DsText variant="label" style={{ fontWeight: '800', color: selected ? '#065f46' : Colors.textSecondary }}>
              {opt}
            </DsText>
            {selected ? (
              <DsText variant="caption" style={{ color: Colors.success, fontWeight: '800', marginTop: 4 }}>
                Correct
              </DsText>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function MatchFollowingGrid({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.pairs)) return null;
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      {q.pairs.map((p, i) => (
        <View key={i} style={styles.matchRow}>
          <View style={styles.matchLeft}>
            <DsText variant="caption" style={styles.matchIdx}>{i + 1}</DsText>
            <DsText variant="body" style={{ flex: 1 }}>{p.left}</DsText>
          </View>
          <Ionicons name="arrow-forward" size={16} color="#0891b2" />
          <View style={styles.matchRight}>
            <DsText variant="caption" style={[styles.matchIdx, { backgroundColor: '#0891b2' }]}>
              {String.fromCharCode(65 + i)}
            </DsText>
            <DsText variant="body" style={{ flex: 1 }}>{p.right}</DsText>
          </View>
        </View>
      ))}
    </View>
  );
}

function AssertionReasonBlocks({ q }: { q: SmartQaQuestion }) {
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      <InfoPanel label="Assertion (A)" tone="warning">{q.assertion}</InfoPanel>
      <InfoPanel label="Reason (R)">{q.reason}</InfoPanel>
    </View>
  );
}

function CaseStudyBlock({ q }: { q: SmartQaQuestion }) {
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      <InfoPanel label="Case study" tone="warning">{q.caseText}</InfoPanel>
      {q.question ? <DsText variant="body" style={{ fontWeight: '700', lineHeight: 22 }}>{q.question}</DsText> : null}
    </View>
  );
}

function SequenceList({ q }: { q: SmartQaQuestion }) {
  if (!Array.isArray(q.items)) return null;
  const order = Array.isArray(q.correctOrder) ? q.correctOrder : q.items.map((it) => it.id || '');
  const byId = Object.fromEntries(q.items.map((it) => [it.id, it.text]));
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      {order.map((id, i) => (
        <View key={id || i} style={styles.seqRow}>
          <View style={styles.seqNum}><DsText variant="caption" style={{ color: '#fff', fontWeight: '800' }}>{i + 1}</DsText></View>
          <DsText variant="body" style={{ flex: 1 }}>{byId[id || ''] || id}</DsText>
        </View>
      ))}
    </View>
  );
}

function QuestionBody({ q, showAnswers }: { q: SmartQaQuestion; showAnswers: boolean }) {
  const type = normalizeQaType(q.type) || 'mcq';
  if (type === 'mcq') {
    return (
      <View>
        {q.question ? <DsText variant="body" style={styles.qText}>{q.question}</DsText> : null}
        {showAnswers ? <McqOptions q={q} /> : null}
      </View>
    );
  }
  if (type === 'true_false') return showAnswers ? <TrueFalseOptions q={q} /> : null;
  if (type === 'match_following') return showAnswers ? <MatchFollowingGrid q={q} /> : null;
  if (type === 'assertion_reason') return <AssertionReasonBlocks q={q} />;
  if (type === 'case_based') return <CaseStudyBlock q={q} />;
  if (type === 'sequence') return showAnswers ? <SequenceList q={q} /> : null;
  if (q.question) return <DsText variant="body" style={styles.qText}>{q.question}</DsText>;
  return null;
}

function QuestionCard({ q, index, showAnswers }: { q: SmartQaQuestion; index: number; showAnswers: boolean }) {
  const type = normalizeQaType(q.type) || 'mcq';
  const diff = q.difficulty as keyof typeof QA_DIFFICULTY_COLORS;
  const diffColors = QA_DIFFICULTY_COLORS[diff];
  const needsAnswer =
    showAnswers &&
    !['mcq', 'true_false', 'match_following', 'sequence'].includes(type) &&
    q.correctAnswer;

  return (
    <View style={styles.qCard}>
      <View style={styles.qStripe} />
      <View style={styles.qBody}>
        <View style={styles.qHeader}>
          <View style={styles.qNum}>
            <DsText variant="caption" style={{ color: '#fff', fontWeight: '800' }}>{index + 1}</DsText>
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              <View style={styles.typeBadge}>
                <DsText variant="caption" style={{ fontWeight: '800', color: '#c2410c', fontSize: 10 }}>
                  {qaTypeLabel(type)}
                </DsText>
              </View>
              {q.difficulty && diffColors ? (
                <View style={[styles.typeBadge, { backgroundColor: diffColors.bg, borderColor: diffColors.border, borderWidth: 1 }]}>
                  <DsText variant="caption" style={{ fontWeight: '800', color: diffColors.text, fontSize: 10 }}>
                    {q.difficulty}
                  </DsText>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        <QuestionBody q={q} showAnswers={showAnswers} />
        {needsAnswer ? <InfoPanel label="Model answer" tone="answer">{formatCorrectAnswer(q.correctAnswer)}</InfoPanel> : null}
        {showAnswers && type === 'assertion_reason' && q.correctAnswer ? (
          <InfoPanel label="Correct A–R relationship" tone="answer">{formatCorrectAnswer(q.correctAnswer)}</InfoPanel>
        ) : null}
        {showAnswers && Array.isArray(q.rubricPoints) && q.rubricPoints.length > 0 ? (
          <InfoPanel label="Rubric">
            <BodyText text={q.rubricPoints.map((p) => `• ${p}`).join('\n')} />
          </InfoPanel>
        ) : null}
        {showAnswers && q.explanation ? <InfoPanel label="Explanation" tone="tip">{q.explanation}</InfoPanel> : null}
      </View>
    </View>
  );
}

export function PracticePreview({
  content,
  meta,
}: {
  content: SmartQaContent;
  meta?: PreviewMeta;
}) {
  const [showAnswers, setShowAnswers] = useState(true);
  const [filterType, setFilterType] = useState('all');
  const questions = content.questions || [];

  const stats = useMemo(() => {
    const byType: Record<string, number> = {};
    const byDiff = { easy: 0, medium: 0, hard: 0 };
    for (const q of questions) {
      const t = normalizeQaType(q.type) || 'other';
      byType[t] = (byType[t] || 0) + 1;
      if (q.difficulty && q.difficulty in byDiff) byDiff[q.difficulty as keyof typeof byDiff] += 1;
    }
    return { byType, byDiff, total: questions.length };
  }, [questions]);

  const filtered =
    filterType === 'all' ? questions : questions.filter((q) => normalizeQaType(q.type) === filterType);

  const typeChips = [
    { id: 'all', label: 'All types', count: stats.total },
    ...QA_QUESTION_TYPES.filter((t) => stats.byType[t]).map((t) => ({
      id: t,
      label: qaTypeLabel(t),
      count: stats.byType[t],
    })),
  ];

  return (
    <View>
      <PreviewHero
        eyebrow="Smart Q&A Practice"
        title={content.title}
        meta={meta}
        gradient={['#ea580c', '#d97706', '#ca8a04']}
        stats={[
          { label: 'Questions', value: stats.total },
          { label: 'Easy', value: stats.byDiff.easy },
          { label: 'Medium', value: stats.byDiff.medium },
          { label: 'Hard', value: stats.byDiff.hard },
        ]}
      />
      <Pressable style={styles.toggleBtn} onPress={() => setShowAnswers((v) => !v)}>
        <Ionicons name={showAnswers ? 'eye-off-outline' : 'eye-outline'} size={18} color={Colors.primary} />
        <DsText variant="caption" style={{ color: Colors.primary, fontWeight: '800' }}>
          {showAnswers ? 'Hide answers' : 'Show answers'}
        </DsText>
      </Pressable>
      <FilterChipRow chips={typeChips} active={filterType} onSelect={setFilterType} />
      {filtered.map((q, i) => (
        <QuestionCard key={q.id || i} q={q} index={i} showAnswers={showAnswers} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    marginBottom: spacing['3'],
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  qCard: {
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: spacing['3'],
  },
  qStripe: { height: 4, backgroundColor: '#ea580c' },
  qBody: { padding: spacing['4'] },
  qHeader: { flexDirection: 'row', gap: 12, marginBottom: 8 },
  qNum: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#ea580c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  typeBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#ffedd5' },
  qText: { fontWeight: '700', lineHeight: 22, marginBottom: 8 },
  optionsList: { gap: 8 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    backgroundColor: Colors.surface,
  },
  optionRowCorrect: { borderColor: '#86efac', backgroundColor: '#ecfdf5' },
  optionLetter: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetterCorrect: { backgroundColor: Colors.success },
  tfRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  tfTile: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    alignItems: 'center',
    backgroundColor: Colors.surface,
  },
  tfTileSelected: { borderColor: '#86efac', backgroundColor: '#ecfdf5' },
  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  matchLeft: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surfaceSubtle,
    padding: 10,
  },
  matchRight: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#a5f3fc',
    backgroundColor: '#ecfeff',
    padding: 10,
  },
  matchIdx: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#334155',
    color: '#fff',
    textAlign: 'center',
    lineHeight: 22,
    fontWeight: '800',
    overflow: 'hidden',
  },
  seqRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#fde68a',
    backgroundColor: '#fffbeb',
    padding: 12,
  },
  seqNum: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#d97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
