import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { getAbacusQuestionLines, practiceModeLabel, type PracticeMode } from '@/src/lib/abacus/practice-utils';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  mode: PracticeMode;
  badge: string;
  score: number;
  total: number;
  category: string;
  levelName: string;
  timeTakenSec: number;
  questions: AbacusQuestionItem[];
  userAnswers: number[];
  saveError?: string;
  onRetry: () => void;
  onViewAllResults?: () => void;
};

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function AbacusSessionResultView({
  mode,
  badge,
  score,
  total,
  category,
  levelName,
  timeTakenSec,
  questions,
  userAnswers,
  saveError,
  onRetry,
  onViewAllResults,
}: Props) {
  const isAssessment = mode === 'assessment';
  const isPhysical = mode === 'physical-practice';
  const title = isAssessment
    ? 'Assessment Results'
    : isPhysical
      ? 'Physical Practice Results'
      : 'Practice Results';
  const subtitle = saveError ? 'Could not save to server' : 'Result saved';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader title={title} subtitle={subtitle} badge={badge} />

      <View style={styles.summary}>
        <Text style={[styles.modeLabel, isAssessment && styles.modeAssessment]}>
          {isAssessment ? 'Assessment Test' : practiceModeLabel(mode)}
        </Text>
        <Text style={styles.scoreLine}>
          Total marks: {score} / {total}
        </Text>
        <Text style={styles.meta}>
          {category} · {levelName}
        </Text>
        {timeTakenSec > 0 ? (
          <Text style={styles.meta}>Time taken: {formatTime(timeTakenSec)}</Text>
        ) : null}
        {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}
        {!saveError ? <Text style={styles.saved}>Result saved</Text> : null}
      </View>

      <View style={styles.grid}>
        {questions.map((q, i) => {
          const correct = Number(q.total);
          const user = userAnswers[i];
          const ok = user != null && !Number.isNaN(user) && user === correct;
          const lines = getAbacusQuestionLines(q);
          return (
            <View key={`${q.index}-${i}`} style={styles.card}>
              <Text style={styles.cardLabel}>Question {i + 1}</Text>
              {lines.map((line, li) => (
                <Text key={li} style={styles.cardQuestion}>
                  {line}
                </Text>
              ))}
              <Text style={styles.cardAnswer}>Your: {user ?? '—'}</Text>
              <Text style={styles.cardAnswer}>Ans: {correct}</Text>
              <Text style={[styles.mark, ok ? styles.markOk : styles.markBad]}>
                {user == null ? '—' : ok ? '✔' : '✘'}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.actions}>
        <SaButton
          label={
            isAssessment
              ? 'Take another assessment'
              : isPhysical
                ? 'Physical practice again'
                : 'Practice again'
          }
          onPress={onRetry}
        />
        {onViewAllResults ? (
          <SaButton label="View all results" variant="outline" onPress={onViewAllResults} />
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 40 },
  summary: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  modeLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.emerald,
    marginBottom: 6,
  },
  modeAssessment: { color: colors.danger },
  scoreLine: { fontSize: 22, fontWeight: '800', color: colors.navy },
  meta: { fontSize: 14, color: colors.textMuted, marginTop: 4 },
  saved: { fontSize: 12, color: colors.emerald, fontWeight: '600', marginTop: 8 },
  saveError: { fontSize: 12, color: colors.danger, marginTop: 8, textAlign: 'center' },
  grid: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: 10,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  cardLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  cardQuestion: { fontSize: 16, fontWeight: '700', color: colors.navy, lineHeight: 24 },
  cardAnswer: { fontSize: 14, color: colors.text, marginTop: 6 },
  mark: { fontSize: 16, fontWeight: '800', marginTop: 4 },
  markOk: { color: colors.emerald },
  markBad: { color: colors.danger },
  actions: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    gap: spacing.sm,
  },
});
