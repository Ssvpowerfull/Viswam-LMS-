import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  applyTeacherQuestionKey,
  formatTeacherQuestionDisplay,
  TEACHER_QUESTION_ENTER_KEY,
  TEACHER_QUESTION_KEYPAD_ROWS,
} from '@/src/lib/abacus/teacher-question-input';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  compact?: boolean;
  keypadOpen?: boolean;
  onKeypadOpenChange?: (open: boolean) => void;
};

export function AbacusTeacherQuestionField({
  value,
  onChange,
  placeholder = 'e.g. (12.5 + 3) × 2',
  compact = false,
  keypadOpen,
  onKeypadOpenChange,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = keypadOpen ?? internalOpen;

  const setOpen = (next: boolean) => {
    onKeypadOpenChange?.(next);
    if (keypadOpen === undefined) setInternalOpen(next);
  };

  const onKey = (key: string) => {
    if (key === TEACHER_QUESTION_ENTER_KEY) {
      setOpen(false);
      return;
    }
    onChange(applyTeacherQuestionKey(value, key));
  };

  const keypad = (
    <View style={[styles.keypad, compact && styles.keypadCompact]}>
      {TEACHER_QUESTION_KEYPAD_ROWS.map((row, rowIndex) => {
        const isEnterRow = row.length === 1 && row[0] === TEACHER_QUESTION_ENTER_KEY;
        return (
          <View
            key={`row-${rowIndex}`}
            style={[styles.keypadRow, isEnterRow && styles.keypadRowEnter]}
          >
            {row.map((key) => {
              const isAction = key === '⌫' || key === 'C';
              const isOp =
                key === '+' ||
                key === '-' ||
                key === '×' ||
                key === '÷' ||
                key === '(' ||
                key === ')';
              const isEnter = key === TEACHER_QUESTION_ENTER_KEY;
              return (
                <Pressable
                  key={key}
                  style={[
                    styles.key,
                    compact && styles.keyCompact,
                    isAction && styles.keyAction,
                    isOp && styles.keyOp,
                    isEnter && styles.keyEnter,
                  ]}
                  onPress={() => onKey(key)}
                  accessibilityRole="button"
                  accessibilityLabel={key === '⌫' ? 'Backspace' : key === 'C' ? 'Clear' : key}
                >
                  <Text
                    style={[
                      styles.keyText,
                      compact && styles.keyTextCompact,
                      isAction && styles.keyTextAction,
                      isOp && styles.keyTextOp,
                      isEnter && styles.keyTextEnter,
                    ]}
                  >
                    {key}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={styles.wrap}>
      <Pressable
        style={[
          styles.display,
          compact && styles.displayCompact,
          open && styles.displayFocused,
        ]}
        onPress={() => setOpen(true)}
        accessibilityRole="text"
        accessibilityLabel="Math question input"
      >
        <Text
          style={[
            styles.displayText,
            compact && styles.displayTextCompact,
            !value && styles.placeholder,
          ]}
          numberOfLines={compact ? 2 : 3}
        >
          {value ? formatTeacherQuestionDisplay(value) : placeholder}
        </Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
        supportedOrientations={['landscape', 'landscape-left', 'landscape-right', 'portrait']}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setOpen(false)} accessibilityLabel="Close keyboard" />
          <View style={styles.modalCenter}>
            <View style={styles.keypadShell}>
              <View style={styles.keypadHeader}>
                <Pressable
                  style={styles.keypadClose}
                  onPress={() => setOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close keyboard"
                  hitSlop={8}
                >
                  <Ionicons name="close" size={18} color={colors.textMuted} />
                </Pressable>
              </View>
              {keypad}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  display: {
    minHeight: 88,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: '#fafbfc',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
  },
  displayCompact: {
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  displayFocused: {
    borderColor: '#93c5fd',
    backgroundColor: colors.white,
  },
  displayText: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.navy,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  displayTextCompact: {
    fontSize: 16,
    lineHeight: 20,
  },
  placeholder: {
    color: colors.textMuted,
    fontWeight: '500',
    fontSize: 14,
  },
  modalRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 31, 58, 0.28)',
  },
  modalCenter: {
    width: '100%',
    maxWidth: 300,
    zIndex: 1,
  },
  keypadShell: {
    width: '100%',
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#0b1f3a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 10,
  },
  keypadHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: spacing.xs,
  },
  keypadClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keypad: {
    gap: 6,
  },
  keypadCompact: {
    gap: 4,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 6,
  },
  keypadRowEnter: {
    marginTop: 2,
  },
  key: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyCompact: {
    minHeight: 36,
    borderRadius: radius.sm,
  },
  keyAction: {
    backgroundColor: '#f1f5f9',
  },
  keyOp: {
    backgroundColor: '#fff7ed',
    borderColor: '#fdba74',
  },
  keyEnter: {
    flex: 1,
    backgroundColor: colors.emerald,
    borderColor: colors.emerald,
    minHeight: 40,
  },
  keyText: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.navy,
  },
  keyTextCompact: {
    fontSize: 15,
  },
  keyTextAction: {
    fontSize: 16,
    color: colors.textMuted,
  },
  keyTextOp: {
    color: '#c2410c',
  },
  keyTextEnter: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
  },
});
