import { StyleSheet, Text, View } from 'react-native';
import type { AbacusQuestionItem } from '@/src/lib/abacus/types';
import { getAbacusQuestionLines, isAbacusExpressionQuestion } from '@/src/lib/abacus/practice-utils';
import { colors } from '@/src/theme';

type Props = {
  question: AbacusQuestionItem;
  align?: 'left' | 'right';
  variant?: 'default' | 'compact' | 'landscape';
};

/** Renders abacus questions — one line for %, BODMAS, √, etc.; stacked lines for column addition. */
export function AbacusQuestionText({ question, align = 'right', variant = 'default' }: Props) {
  const lines = getAbacusQuestionLines(question);
  const singleLine = isAbacusExpressionQuestion(question);
  const textAlign = align === 'left' ? 'left' : 'right';

  if (singleLine) {
    return (
      <View style={styles.singleWrap}>
        <Text
          style={[
            styles.expr,
            variant === 'compact' && styles.exprCompact,
            variant === 'landscape' && styles.exprLandscape,
            { textAlign },
          ]}
          numberOfLines={2}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
        >
          {lines[0] ?? '?'}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.stack, align === 'right' ? styles.stackRight : null]}>
      {lines.map((line, i) => (
        <Text
          key={i}
          style={[
            styles.line,
            variant === 'landscape' && styles.lineLandscape,
            variant === 'compact' && styles.lineCompact,
            { textAlign },
          ]}
        >
          {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  singleWrap: {
    width: '100%',
    minHeight: 22,
    justifyContent: 'center',
  },
  expr: {
    width: '100%',
    fontSize: 14,
    fontWeight: '700',
    color: colors.navy,
    lineHeight: 18,
  },
  exprCompact: {
    fontSize: 13,
    lineHeight: 17,
  },
  exprLandscape: {
    fontSize: 18,
    lineHeight: 24,
  },
  stack: {
    width: '100%',
    gap: 2,
  },
  stackRight: {
    alignItems: 'flex-end',
  },
  line: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.navy,
    lineHeight: 22,
  },
  lineCompact: {
    fontSize: 14,
    lineHeight: 18,
  },
  lineLandscape: {
    fontSize: 20,
    lineHeight: 26,
  },
});
