import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ExamQuestion, ExamResult } from '@/src/lib/exam-api';
import { normalizeQuestionOptions } from '@/src/lib/exam-question-display';
import {
  buildQuestionReviewList,
  formatCorrectAnswer,
  formatReviewDuration,
  formatUserAnswer,
  isAnswerSelected,
  labelReviewSubject,
  type QuestionReviewStatus,
} from '@/src/lib/exam-review-utils';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Props = {
  result: ExamResult;
  questions: ExamQuestion[];
  examTitle?: string;
  onBack: () => void;
};

type Filter = 'all' | QuestionReviewStatus;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'correct', label: 'Correct' },
  { key: 'wrong', label: 'Wrong' },
  { key: 'not_answered', label: 'Skipped' },
];

function statusTheme(status: QuestionReviewStatus) {
  if (status === 'correct') {
    return {
      label: 'Correct',
      icon: 'checkmark-circle' as const,
      colors: ['#10b981', '#0d9488'] as [string, string],
      chipBg: '#d1fae5',
      chipText: '#065f46',
      gridBg: '#ecfdf5',
      gridText: '#047857',
    };
  }
  if (status === 'wrong') {
    return {
      label: 'Incorrect',
      icon: 'close-circle' as const,
      colors: ['#f43f5e', '#dc2626'] as [string, string],
      chipBg: '#fee2e2',
      chipText: '#991b1b',
      gridBg: '#fef2f2',
      gridText: '#b91c1c',
    };
  }
  return {
    label: 'Not answered',
    icon: 'remove-circle' as const,
    colors: ['#64748b', '#475569'] as [string, string],
    chipBg: '#f1f5f9',
    chipText: '#475569',
    gridBg: '#f8fafc',
    gridText: '#64748b',
  };
}

export function ExamReviewNative({ result, questions, examTitle, onBack }: Props) {
  const { colors: c } = useAppAppearance();
  const [filter, setFilter] = useState<Filter>('all');
  const [visiblePos, setVisiblePos] = useState(0);

  const reviewList = useMemo(() => buildQuestionReviewList(result, questions), [result, questions]);

  const counts = useMemo(
    () => ({
      correct: reviewList.filter((r) => r.meta.status === 'correct').length,
      wrong: reviewList.filter((r) => r.meta.status === 'wrong').length,
      skipped: reviewList.filter((r) => r.meta.status === 'not_answered').length,
    }),
    [reviewList],
  );

  const visibleIndices = useMemo(() => {
    if (filter === 'all') return reviewList.map((r) => r.index);
    return reviewList.filter((r) => r.meta.status === filter).map((r) => r.index);
  }, [filter, reviewList]);

  useEffect(() => {
    setVisiblePos(0);
  }, [filter]);

  if (!questions.length) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top', 'bottom']}>
        <View style={styles.empty}>
          <Ionicons name="book-outline" size={40} color={c.textMuted} />
          <Text style={[styles.emptyText, { color: c.textMuted }]}>No questions to review.</Text>
          <Pressable style={[styles.primaryBtn, { backgroundColor: c.primary }]} onPress={onBack}>
            <Text style={styles.primaryBtnText}>Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const currentIndex = visibleIndices[visiblePos] ?? 0;
  const current = questions[currentIndex];
  const meta = reviewList[currentIndex]?.meta;
  const status = meta?.status || 'not_answered';
  const theme = statusTheme(status);
  const answers = (result.answers || {}) as Record<string, unknown>;
  const qId = String(current._id);
  const userAns = answers[qId];
  const displayOptions = normalizeQuestionOptions(current.options, current.correctAnswer);
  const title = examTitle || result.examTitle;
  const progressPct = ((visiblePos + 1) / Math.max(visibleIndices.length, 1)) * 100;
  const visibleSet = new Set(visibleIndices);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: c.border, backgroundColor: c.surface }]}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={c.primary} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: 8 }}>
          <Text style={styles.headerKicker}>Answer review</Text>
          <Text style={[styles.headerTitle, { color: c.primary }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.pad}>
        <View style={styles.summaryRow}>
          <SummaryBox label="Correct" value={counts.correct} bg="#ecfdf5" fg="#047857" />
          <SummaryBox label="Wrong" value={counts.wrong} bg="#fef2f2" fg="#b91c1c" />
          <SummaryBox label="Skipped" value={counts.skipped} bg={c.chipBg} fg={c.textMuted} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {FILTERS.map(({ key, label }) => {
            const count =
              key === 'all'
                ? questions.length
                : key === 'correct'
                  ? counts.correct
                  : key === 'wrong'
                    ? counts.wrong
                    : counts.skipped;
            const active = filter === key;
            return (
              <Pressable
                key={key}
                style={[
                  styles.filterChip,
                  { borderColor: c.border, backgroundColor: c.surface },
                  active && styles.filterChipActive,
                ]}
                onPress={() => setFilter(key)}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: c.textSecondary },
                    active && styles.filterTextActive,
                  ]}
                >
                  {label} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={[styles.gridCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.gridTitle, { color: c.textMuted }]}>Jump to question</Text>
          <View style={styles.grid}>
            {questions.map((_, index) => {
              const st = reviewList[index]?.meta.status || 'not_answered';
              const t = statusTheme(st);
              const isCurrent = index === currentIndex;
              const isVisible = visibleSet.has(index);
              return (
                <Pressable
                  key={index}
                  disabled={!isVisible}
                  onPress={() => {
                    const pos = visibleIndices.indexOf(index);
                    if (pos >= 0) setVisiblePos(pos);
                  }}
                  style={[
                    styles.gridCell,
                    { backgroundColor: t.gridBg },
                    isCurrent && styles.gridCellActive,
                    !isVisible && styles.gridCellHidden,
                  ]}
                >
                  <Text style={[styles.gridCellText, { color: t.gridText }]}>{index + 1}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {visibleIndices.length === 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.cardMeta, { color: c.textSecondary }]}>No questions in this filter.</Text>
          </View>
        ) : (
          <>
            <View style={styles.progressBlock}>
              <View style={styles.progressLabels}>
                <Text style={[styles.progressText, { color: c.textMuted }]}>
                  Q{currentIndex + 1} of {questions.length}
                </Text>
                <Text style={[styles.progressText, { color: c.textMuted }]}>
                  {visiblePos + 1}/{visibleIndices.length} shown
                </Text>
              </View>
              <View style={[styles.progressTrack, { backgroundColor: c.chipBg }]}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>
            </View>

            <View style={[styles.questionCard, { backgroundColor: c.surface, borderColor: c.border }]}>
              <LinearGradient colors={theme.colors} style={styles.statusBanner}>
                <Ionicons name={theme.icon} size={20} color="#fff" />
                <Text style={styles.statusLabel}>{theme.label}</Text>
                {meta?.timeTaken ? (
                  <Text style={styles.statusTime}>{formatReviewDuration(meta.timeTaken)}</Text>
                ) : null}
              </LinearGradient>

              <View style={styles.questionBody}>
                <View style={styles.badgeRow}>
                  <View style={[styles.badge, { backgroundColor: c.chipBg }]}>
                    <Text style={[styles.badgeText, { color: c.textSecondary }]}>Q{currentIndex + 1}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: c.chipBg }]}>
                    <Text style={[styles.badgeText, { color: c.textSecondary }]}>
                      {current.questionType?.toUpperCase()}
                    </Text>
                  </View>
                  {meta?.subject ? (
                    <View style={[styles.badge, styles.badgeIndigo]}>
                      <Text style={[styles.badgeText, styles.badgeIndigoText]}>
                        {labelReviewSubject(meta.subject)}
                      </Text>
                    </View>
                  ) : null}
                  {meta?.chapter ? (
                    <View style={[styles.badge, { backgroundColor: c.chipBg }]}>
                      <Text style={[styles.badgeText, { color: c.textSecondary }]}>{meta.chapter}</Text>
                    </View>
                  ) : null}
                  <View style={[styles.badge, { backgroundColor: c.chipBg }]}>
                    <Text style={[styles.badgeText, { color: c.textSecondary }]}>{current.marks} marks</Text>
                  </View>
                </View>

                <Text style={[styles.qText, { color: c.text }]}>{current.questionText}</Text>
                {(current.questionImages?.length ? current.questionImages : current.questionImage ? [current.questionImage] : []).map((src) => (
                  <Image key={src} source={{ uri: src }} style={{ width: '100%', height: 180, marginTop: 8 }} resizeMode="contain" />
                ))}

                {displayOptions.length > 0
                  ? displayOptions.map((opt) => {
                      const selected = isAnswerSelected(opt.text, userAns);
                      const isCorrectOpt = opt.isCorrect;
                      return (
                        <View
                          key={opt.label}
                          style={[
                            styles.option,
                            {
                              borderColor: c.border,
                              backgroundColor: c.surfaceElevated,
                            },
                            isCorrectOpt && styles.optionCorrect,
                            selected && !isCorrectOpt && styles.optionWrong,
                          ]}
                        >
                          <View
                            style={[
                              styles.optionLetter,
                              {
                                backgroundColor: c.surface,
                                borderColor: c.border,
                              },
                              isCorrectOpt && styles.optionLetterCorrect,
                              selected && !isCorrectOpt && styles.optionLetterWrong,
                            ]}
                          >
                            <Text
                              style={[
                                styles.optionLetterText,
                                { color: c.textSecondary },
                                (isCorrectOpt || (selected && !isCorrectOpt)) && styles.optionLetterTextLight,
                              ]}
                            >
                              {opt.label}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            {opt.text ? <Text style={[styles.optionText, { color: c.text }]}>{opt.text}</Text> : null}
                            {opt.image ? (
                              <Image source={{ uri: opt.image }} style={{ width: '100%', height: 140, marginTop: 8 }} resizeMode="contain" />
                            ) : null}
                            {selected ? <Text style={styles.optionTagYour}>Your choice</Text> : null}
                            {isCorrectOpt ? <Text style={styles.optionTagCorrect}>Correct answer</Text> : null}
                          </View>
                          <Ionicons
                            name={isCorrectOpt ? 'checkmark-circle' : selected ? 'close-circle' : 'ellipse-outline'}
                            size={20}
                            color={isCorrectOpt ? '#059669' : selected ? '#dc2626' : c.textMuted}
                          />
                        </View>
                      );
                    })
                  : (
                    <View style={styles.answerGrid}>
                      <AnswerBox
                        title="Your answer"
                        value={formatUserAnswer(userAns)}
                        tone={status === 'correct' ? 'success' : status === 'wrong' ? 'error' : 'neutral'}
                      />
                      <AnswerBox title="Correct answer" value={formatCorrectAnswer(current)} tone="success" />
                    </View>
                  )}

                {current.explanation ? (
                  <View style={styles.explanation}>
                    <View style={styles.explanationHeader}>
                      <Ionicons name="bulb" size={16} color="#b45309" />
                      <Text style={styles.explanationTitle}>Explanation</Text>
                    </View>
                    <Text style={styles.explanationText}>{current.explanation}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: c.border, backgroundColor: c.surface }]}>
        <Pressable
          style={[
            styles.footerBtn,
            styles.footerBtnOutline,
            { borderColor: c.border },
            visiblePos === 0 && styles.footerBtnDisabled,
          ]}
          disabled={visiblePos === 0}
          onPress={() => setVisiblePos((p) => Math.max(0, p - 1))}
        >
          <Text style={[styles.footerBtnOutlineText, { color: c.primary }]}>Previous</Text>
        </Pressable>
        <Pressable
          style={[
            styles.footerBtn,
            styles.footerBtnPrimary,
            { backgroundColor: c.primary },
            visiblePos >= visibleIndices.length - 1 && styles.footerBtnDisabled,
          ]}
          disabled={visiblePos >= visibleIndices.length - 1}
          onPress={() => setVisiblePos((p) => Math.min(visibleIndices.length - 1, p + 1))}
        >
          <Text style={styles.footerBtnPrimaryText}>Next</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function SummaryBox({
  label,
  value,
  bg,
  fg,
}: {
  label: string;
  value: number;
  bg: string;
  fg: string;
}) {
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.summaryBox, { backgroundColor: bg }]}>
      <Text style={[styles.summaryValue, { color: fg }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: c.textSecondary }]}>{label}</Text>
    </View>
  );
}

function AnswerBox({
  title,
  value,
  tone,
}: {
  title: string;
  value: string;
  tone: 'success' | 'error' | 'neutral';
}) {
  const { colors: c } = useAppAppearance();
  const bg = tone === 'success' ? '#ecfdf5' : tone === 'error' ? '#fef2f2' : c.chipBg;
  const border = tone === 'success' ? '#a7f3d0' : tone === 'error' ? '#fecaca' : c.border;
  const titleColor = tone === 'success' ? '#047857' : tone === 'error' ? '#b91c1c' : c.textMuted;
  return (
    <View style={[styles.answerBox, { backgroundColor: bg, borderColor: border }]}>
      <Text style={[styles.answerBoxTitle, { color: titleColor }]}>{title}</Text>
      <Text style={[styles.answerBoxValue, { color: c.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['3'],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerKicker: { fontSize: 10, fontWeight: '700', color: '#4f46e5', textTransform: 'uppercase' },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  pad: { padding: spacing['4'], paddingBottom: spacing['6'], gap: spacing['3'] },
  summaryRow: { flexDirection: 'row', gap: 8 },
  summaryBox: { flex: 1, borderRadius: radius.lg, padding: 12, alignItems: 'center' },
  summaryValue: { fontSize: 22, fontWeight: '900' },
  summaryLabel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterChipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  filterText: { fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: '#fff' },
  gridCard: {
    borderRadius: radius.lg,
    padding: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
  },
  gridTitle: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  gridCell: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCellActive: { borderWidth: 2, borderColor: '#4f46e5' },
  gridCellHidden: { opacity: 0.25 },
  gridCellText: { fontSize: 12, fontWeight: '800' },
  progressBlock: { gap: 6 },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { fontSize: 11, fontWeight: '600' },
  progressTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#6366f1', borderRadius: 3 },
  questionCard: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing['4'],
    paddingVertical: 12,
  },
  statusLabel: { color: '#fff', fontWeight: '800', fontSize: 15 },
  statusTime: { marginLeft: 'auto', color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '600' },
  questionBody: { padding: spacing['4'], gap: 12 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeIndigo: { backgroundColor: '#eef2ff' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeIndigoText: { color: '#4338ca' },
  qText: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderWidth: 2,
    borderRadius: radius.lg,
    padding: 12,
  },
  optionCorrect: { borderColor: '#6ee7b7', backgroundColor: '#ecfdf5' },
  optionWrong: { borderColor: '#fca5a5', backgroundColor: '#fef2f2' },
  optionLetter: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetterCorrect: { backgroundColor: '#059669', borderColor: '#059669' },
  optionLetterWrong: { backgroundColor: '#dc2626', borderColor: '#dc2626' },
  optionLetterText: { fontWeight: '800', fontSize: 13 },
  optionLetterTextLight: { color: '#fff' },
  optionText: { fontSize: 14, lineHeight: 20 },
  optionTagYour: { fontSize: 11, fontWeight: '700', color: '#4338ca', marginTop: 4 },
  optionTagCorrect: { fontSize: 11, fontWeight: '700', color: '#047857', marginTop: 2 },
  answerGrid: { gap: 8 },
  answerBox: { borderRadius: radius.lg, borderWidth: 1, padding: 12 },
  answerBoxTitle: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  answerBoxValue: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  explanation: {
    backgroundColor: '#fffbeb',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#fde68a',
    padding: 12,
  },
  explanationHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  explanationTitle: { fontSize: 13, fontWeight: '800', color: '#b45309' },
  explanationText: { fontSize: 13, lineHeight: 20, color: '#78350f' },
  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: spacing['4'],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtn: { flex: 1, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  footerBtnOutline: { borderWidth: 1 },
  footerBtnPrimary: {},
  footerBtnDisabled: { opacity: 0.45 },
  footerBtnOutlineText: { fontWeight: '700' },
  footerBtnPrimaryText: { color: '#fff', fontWeight: '800' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  emptyText: {},
  card: {
    borderRadius: radius.lg,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardMeta: { fontSize: 13, textAlign: 'center' },
  primaryBtn: {
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800' },
});
