import { Text, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import type { textVariants } from '../tokens/typography';

type Variant = keyof typeof textVariants;

type Props = TextProps & {
  variant?: Variant;
  color?: 'text' | 'secondary' | 'muted' | 'primary' | 'success' | 'accent' | 'danger' | 'inverse';
  children: React.ReactNode;
};

export function DsText({ variant = 'body', color = 'text', style, children, ...rest }: Props) {
  const { theme } = useTheme();
  const v = theme.typography.variants[variant];
  const colorMap = {
    text: theme.colors.text,
    secondary: theme.colors.textSecondary,
    muted: theme.colors.textMuted,
    primary: theme.colors.primary,
    success: theme.colors.success,
    accent: theme.colors.accent,
    danger: theme.colors.danger,
    inverse: theme.colors.textInverse,
  };
  return (
    <Text
      style={[v as TextStyle, { color: colorMap[color] }, style]}
      accessibilityRole={variant.startsWith('h') ? 'header' : undefined}
      {...rest}
    >
      {children}
    </Text>
  );
}
