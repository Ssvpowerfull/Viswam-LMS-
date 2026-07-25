import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { AbacusQuestionText } from '@/src/components/abacus/AbacusQuestionText';
import {
  PHYSICAL_PRACTICE_LABEL,
  formatAbacusLevelLabel,
  formatAbacusResultMeta,
  practiceModeLabel,
  scoreAbacusAnswer,
  type PracticeMode,
} from '@/src/lib/abacus/practice-utils';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  mode: PracticeMode;
  badge: string;
  portalRole: AbacusPortalRole;
  score: number;
  total: number;
  category: string;
  levelName: string;
  timeTakenSec: number;
  questions: AbacusQuestionItem[];
  userAnswers: number[];
  saveError?: string;
  schoolName?: string;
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
  portalRole,
  score,
  total,
  category,
  levelName,
  timeTakenSec,
  questions,
  userAnswers,
  saveError,
  schoolName,
  onRetry,
  onViewAllResults,
}: Props) {
  const tabBarInset = useTabBarBottomInset();
  const isAssessment = mode === 'assessment';
  const isPhysical = mode === 'physical-practice';
  const title = isAssessment
    ? 'Assessment Results'
    : isPhysical
      ? `${PHYSICAL_PRACTICE_LABEL} Results`
      : 'Result Sheet';
  const subtitle = saveError ? 'Could not save to server' : 'Result saved';
  const levelLabel = formatAbacusLevelLabel(category, levelName) || String(levelName || '').trim();

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(40, tabBarInset + 24) }]}
    >
      <AbacusPortalHeader
        portalRole={portalRole}
        title={title}
        subtitle={schoolName || subtitle}
        badge={badge}
      />

      <View style={styles.summary}>
        <Text style={[styles.modeLabel, isAssessment && styles.modeAssessment]}>
          {isAssessment ? 'Assessment Test' : practiceModeLabel(mode)}
        </Text>
        <Text style={styles.scoreLine}>
          Total marks: {score} / {total}
        </Text>
        <Text style={styles.meta}>{formatAbacusResultMeta(category, levelName)}</Text>
        {levelLabel ? <Text style={styles.levelLine}>Level: {levelLabel}</Text> : null}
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
          const answered = user != null && !Number.isNaN(user);
          const ok = answered && scoreAbacusAnswer(user, correct);
          return (
            <View key={`${q.index}-${i}`} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardLabel}>Question {i + 1}</Text>
                <Text style={[styles.mark, ok ? styles.markOk : styles.markBad]}>
                  {!answered ? '·' : ok ? '✔' : '✘'}
                </Text>
              </View>
              <View style={styles.questionBody}>
                <AbacusQuestionText question={q} variant="compact" />
              </View>
              <Text style={styles.cardAnswer}>
                Your: {answered ? String(user) : 'Not answered'}
              </Text>
              <Text style={styles.cardAnswer}>Ans: {correct}</Text>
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
                ? `${PHYSICAL_PRACTICE_LABEL} again`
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
  content: { flexGrow: 1 },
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
  levelLine: { fontSize: 16, fontWeight: '700', color: colors.navy, marginTop: 6 },
  saved: { fontSize: 12, color: colors.emerald, fontWeight: '600', marginTop: 8 },
  saveError: { fontSize: 12, color: colors.danger, marginTop: 8, textAlign: 'center' },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    columnGap: 10,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  card: {
    width: '48%',
    minHeight: 120,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    justifyContent: 'space-between',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  questionBody: {
    flexGrow: 1,
    marginBottom: 8,
    width: '100%',
  },
  cardLabel: { fontSize: 10, fontWeight: '700', color: colors.textMuted },
  cardAnswer: { fontSize: 12, color: colors.text, lineHeight: 20, marginTop: 4 },
  mark: { fontSize: 14, fontWeight: '800' },
  markOk: { color: colors.emerald },
  markBad: { color: colors.danger },
  actions: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    gap: spacing.sm,
  },
});
