import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { getAbacusQuestionLines } from '@/src/lib/abacus/practice-utils';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  question: AbacusQuestionItem;
  questionIndex: number;
  answer: number;
  onNext: () => void;
  isLast: boolean;
  busy?: boolean;
  timerLabel?: string | null;
};

/** Question column — matches web generator.js layout. */
export function AbacusQuestionPanel({
  question,
  questionIndex,
  answer,
  onNext,
  isLast,
  busy,
  timerLabel,
}: Props) {
  const lines = getAbacusQuestionLines(question);
  const answerText = answer === 0 ? '' : String(answer);

  return (
    <View style={styles.wrap}>
      {timerLabel ? (
        <View style={styles.timer}>
          <Text style={styles.timerText}>{timerLabel}</Text>
        </View>
      ) : null}

      <View style={styles.problem}>
        <View style={styles.qLeft}>
          <Text style={styles.qLabel}>Question</Text>
          <Text style={styles.qNum}>{questionIndex + 1}</Text>
        </View>

        <View style={styles.qRight}>
          {lines.map((line, i) => (
            <Text key={`${questionIndex}-${i}`} style={styles.qLine}>
              {line}
            </Text>
          ))}
        </View>
      </View>

      <TextInput
        style={styles.answerInput}
        value={answerText}
        editable={false}
        placeholder=""
        placeholderTextColor={colors.textMuted}
      />

      <Pressable
        style={[styles.nextBtn, busy && styles.nextBtnDisabled]}
        onPress={onNext}
        disabled={busy}
      >
        <Text style={styles.nextBtnText}>{isLast ? 'Finish' : 'Next'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  timer: {
    alignSelf: 'flex-start',
    backgroundColor: colors.abacus.valueBox,
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    marginBottom: spacing.sm,
  },
  timerText: { color: colors.abacus.accentDark, fontWeight: '700', fontSize: 14 },
  problem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
    minHeight: 72,
  },
  qLeft: {
    minWidth: 52,
    flexShrink: 0,
    paddingTop: 2,
  },
  qLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.navy,
  },
  qNum: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 2,
  },
  qRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  qLine: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.navy,
    lineHeight: 22,
    textAlign: 'right',
  },
  answerInput: {
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
    borderRadius: radius.sm,
    backgroundColor: colors.abacus.valueBox,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.sm,
    minHeight: 40,
  },
  nextBtn: {
    backgroundColor: colors.abacus.accent,
    borderRadius: radius.pill,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  nextBtnDisabled: { opacity: 0.6 },
  nextBtnText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 14,
    textAlign: 'center',
  },
});
