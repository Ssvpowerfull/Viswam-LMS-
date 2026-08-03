import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AbacusQuestionText } from '@/src/components/abacus/AbacusQuestionText';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { sanitizeDecimalAnswerInput } from '@/src/lib/abacus/practice-utils';
import { SaButton } from '@/src/components/super-admin/form-ui';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { radius, spacing } from '@/src/theme';
import type { AppAppearanceColors } from '@/src/theme/app-appearance';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

type Props = {
  questions: AbacusQuestionItem[];
  answers: string[];
  allowDecimalAnswers?: boolean;
  onChangeAnswer: (index: number, value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  busy?: boolean;
};

function PhysicalProblemCard({
  question,
  questionNumber,
  value,
  onChange,
  allowDecimalAnswers,
  styles,
  placeholderColor,
}: {
  question: AbacusQuestionItem;
  questionNumber: number;
  value: string;
  onChange: (value: string) => void;
  allowDecimalAnswers?: boolean;
  styles: ReturnType<typeof createStyles>;
  placeholderColor: string;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.serial}>Q{questionNumber}</Text>
      <AbacusQuestionText question={question} variant="compact" align="right" />
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={(text) =>
          onChange(allowDecimalAnswers ? sanitizeDecimalAnswerInput(text) : text.replace(/[^\d]/g, ''))
        }
        keyboardType={allowDecimalAnswers ? 'decimal-pad' : 'number-pad'}
        placeholder={allowDecimalAnswers ? 'e.g. 12.5' : 'Answer'}
        placeholderTextColor={placeholderColor}
      />
    </View>
  );
}

function createStyles(c: AppAppearanceColors) {
  return StyleSheet.create({
    wrap: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
    },
    sheetTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: c.text,
      marginBottom: spacing.md,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    cell: {
      width: '48%',
      flexGrow: 1,
      minWidth: 148,
    },
    cellTv: {
      width: '32%',
      flexGrow: 0,
      minWidth: 220,
    },
    card: {
      flex: 1,
      borderWidth: 2,
      borderColor: c.border,
      borderRadius: radius.lg,
      backgroundColor: c.surface,
      padding: 10,
      gap: 6,
      minHeight: 130,
    },
    serial: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: c.accent,
    },
    input: {
      marginTop: 'auto',
      borderWidth: 2,
      borderColor: c.inputBorder,
      borderRadius: radius.md,
      paddingVertical: 8,
      paddingHorizontal: 10,
      fontSize: 16,
      fontWeight: '600',
      color: c.text,
      backgroundColor: c.inputBg,
      textAlign: 'right',
    },
    actions: {
      marginTop: spacing.lg,
      gap: spacing.md,
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: c.border,
      paddingTop: spacing.lg,
    },
    clearBtn: {
      color: c.textMuted,
      fontWeight: '600',
      fontSize: 14,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
    },
  });
}

/** All physical-practice questions on one scrollable exercise sheet. */
export function AbacusPhysicalPracticeSheet({
  questions,
  answers,
  allowDecimalAnswers = false,
  onChangeAnswer,
  onSubmit,
  onClear,
  busy,
}: Props) {
  const { colors: c } = useAppAppearance();
  const { isTv } = useDeviceFormFactor();
  const tabBarInset = useTabBarBottomInset();
  const styles = useMemo(() => createStyles(c), [c]);

  return (
    <View style={[styles.wrap, { paddingBottom: tabBarInset + spacing.lg }]}>
      <Text style={styles.sheetTitle}>
        Exercise Sheet · {questions.length} questions
        {allowDecimalAnswers ? ' · decimals allowed' : ''}
      </Text>
      <View style={styles.grid}>
        {questions.map((q, i) => (
          <View key={q.index ?? i} style={[styles.cell, isTv && styles.cellTv]}>
            <PhysicalProblemCard
              question={q}
              questionNumber={i + 1}
              value={answers[i] ?? ''}
              allowDecimalAnswers={allowDecimalAnswers}
              onChange={(v) => onChangeAnswer(i, v)}
              styles={styles}
              placeholderColor={c.textMuted}
            />
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        <SaButton label={busy ? 'Checking…' : 'Check Answers'} onPress={onSubmit} loading={busy} />
        <Pressable onPress={onClear} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.clearBtn}>Clear Answers</Text>
        </Pressable>
      </View>
    </View>
  );
}
