import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AbacusQuestionText } from '@/src/components/abacus/AbacusQuestionText';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { sanitizeDecimalAnswerInput } from '@/src/lib/abacus/practice-utils';
import { radius, spacing } from '@/src/theme';
import type { AppAppearanceColors } from '@/src/theme/app-appearance';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Props = {
  question: AbacusQuestionItem;
  questionIndex: number;
  answer: number;
  onNext: () => void;
  isLast: boolean;
  busy?: boolean;
  timerLabel?: string | null;
  /** Type answer manually (Seniors S4+). */
  manualEntry?: boolean;
  allowDecimals?: boolean;
  manualAnswer?: string;
  onManualAnswerChange?: (value: string) => void;
  canSubmit?: boolean;
  /** Tighter top-aligned layout for landscape practice modal. */
  variant?: 'default' | 'landscape';
};

/** Question column - matches web generator.js layout. */
export function AbacusQuestionPanel({
  question,
  questionIndex,
  answer,
  onNext,
  isLast,
  busy,
  timerLabel,
  manualEntry = false,
  allowDecimals = false,
  manualAnswer = '',
  onManualAnswerChange,
  canSubmit = true,
  variant = 'default',
}: Props) {
  const { colors: c } = useAppAppearance();
  const styles = useMemo(() => createStyles(c), [c]);
  const sorobanAnswerText = answer === 0 ? '' : String(answer);
  const isLandscape = variant === 'landscape';

  const timer = timerLabel ? (
    <View style={[styles.timer, isLandscape && styles.timerLandscape]}>
      <Text style={styles.timerText}>{timerLabel}</Text>
    </View>
  ) : null;

  return (
    <View style={[styles.wrap, isLandscape && styles.wrapLandscape]}>
      {!isLandscape ? timer : null}

      {isLandscape ? (
        <>
          <View style={styles.headerLandscape}>
            <Text style={styles.qLabelLandscape}>Question</Text>
            <Text style={styles.qNumLandscape}>{questionIndex + 1}</Text>
          </View>
          <View style={styles.problemBodyLandscape}>
            <AbacusQuestionText question={question} variant="landscape" />
          </View>
        </>
      ) : (
        <View style={styles.problem}>
          <View style={styles.qLeft}>
            <Text style={styles.qLabel}>Question</Text>
            <Text style={styles.qNum}>{questionIndex + 1}</Text>
          </View>
          <View style={styles.qRight}>
            <AbacusQuestionText question={question} />
          </View>
        </View>
      )}

      {isLandscape ? timer : null}

      {manualEntry ? (
        <>
          <Text style={styles.manualHint}>
            {allowDecimals ? 'Type your answer (decimals allowed)' : 'Type your answer'}
          </Text>
          <TextInput
            style={styles.answerInput}
            value={manualAnswer}
            onChangeText={(text) =>
              onManualAnswerChange?.(
                allowDecimals ? sanitizeDecimalAnswerInput(text) : text.replace(/[^\d]/g, ''),
              )
            }
            keyboardType={allowDecimals ? 'decimal-pad' : 'number-pad'}
            placeholder="Enter answer"
            placeholderTextColor={c.textMuted}
            returnKeyType="done"
          />
        </>
      ) : (
        <TextInput
          style={styles.answerInput}
          value={sorobanAnswerText}
          editable={false}
          placeholder=""
          placeholderTextColor={c.textMuted}
        />
      )}

      <Pressable
        style={[styles.nextBtn, (busy || !canSubmit) && styles.nextBtnDisabled]}
        onPress={onNext}
        disabled={busy || !canSubmit}
      >
        <Text style={styles.nextBtnText}>{isLast ? 'Submit' : 'Next'}</Text>
      </Pressable>
    </View>
  );
}

function createStyles(c: AppAppearanceColors) {
  return StyleSheet.create({
    wrap: {
      flex: 1,
      justifyContent: 'flex-start',
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
    },
    wrapLandscape: {
      flex: 0,
      flexGrow: 0,
      paddingTop: 0,
      paddingBottom: 0,
    },
    timer: {
      alignSelf: 'flex-start',
      backgroundColor: c.chipBg,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.pill,
      marginBottom: spacing.sm,
    },
    timerLandscape: {
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
    },
    timerText: { color: c.accent, fontWeight: '700', fontSize: 14 },
    problem: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.sm,
      marginBottom: spacing.sm,
      minHeight: 72,
    },
    headerLandscape: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 6,
      marginBottom: spacing.xs,
    },
    qNumLandscape: {
      fontSize: 18,
      fontWeight: '800',
      color: c.text,
    },
    problemBodyLandscape: {
      marginTop: spacing.md,
      marginBottom: spacing.sm,
      alignItems: 'flex-end',
      paddingRight: 4,
    },
    qLeft: {
      minWidth: 52,
      flexShrink: 0,
      paddingTop: 2,
    },
    qLabel: {
      fontSize: 11,
      fontWeight: '700',
      color: c.text,
    },
    qLabelLandscape: {
      fontSize: 12,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: c.textMuted,
    },
    qNum: {
      fontSize: 18,
      fontWeight: '800',
      color: c.text,
      marginTop: 2,
    },
    qRight: {
      flex: 1,
      alignItems: 'flex-end',
    },
    manualHint: {
      fontSize: 10,
      fontWeight: '600',
      color: c.textMuted,
      marginBottom: 4,
    },
    answerInput: {
      borderWidth: 1,
      borderColor: c.inputBorder,
      borderRadius: radius.sm,
      backgroundColor: c.inputBg,
      paddingHorizontal: 10,
      paddingVertical: 8,
      fontSize: 16,
      fontWeight: '700',
      color: c.text,
      marginBottom: spacing.sm,
      minHeight: 40,
    },
    nextBtn: {
      backgroundColor: c.accent,
      borderRadius: radius.pill,
      paddingVertical: 10,
      paddingHorizontal: 16,
      alignSelf: 'stretch',
      alignItems: 'center',
    },
    nextBtnDisabled: { opacity: 0.6 },
    nextBtnText: {
      color: c.accentOnAccent,
      fontWeight: '700',
      fontSize: 14,
      textAlign: 'center',
    },
  });
}
