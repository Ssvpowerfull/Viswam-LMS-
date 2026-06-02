import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsText } from './DsText';

type Props = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
};

export function DsInput({ label, hint, error, style, ...rest }: Props) {
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    wrap: { marginBottom: t.spacing['4'] },
    input: {
      minHeight: t.layout.minTouchTarget,
      borderRadius: t.radius.input,
      borderWidth: 1,
      borderColor: error ? t.colors.danger : t.colors.inputBorder,
      backgroundColor: t.colors.inputBg,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: t.typography.fontSize.md,
      color: t.colors.text,
    },
    hint: { marginTop: 6 },
  }));

  return (
    <View style={styles.wrap}>
      {label ? (
        <DsText variant="label" color="secondary" style={{ marginBottom: 8 }}>
          {label}
        </DsText>
      ) : null}
      <TextInput
        placeholderTextColor={theme.colors.textMuted}
        style={[styles.input, style]}
        accessibilityLabel={label || rest.placeholder}
        {...rest}
      />
      {error ? (
        <DsText variant="caption" color="danger" style={styles.hint}>
          {error}
        </DsText>
      ) : hint ? (
        <DsText variant="caption" color="muted" style={styles.hint}>
          {hint}
        </DsText>
      ) : null}
    </View>
  );
}
