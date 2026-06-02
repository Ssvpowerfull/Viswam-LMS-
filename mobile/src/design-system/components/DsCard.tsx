import { View, type ViewProps } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';

type Props = ViewProps & {
  children: React.ReactNode;
  elevated?: boolean;
  padding?: boolean;
};

export function DsCard({ children, elevated, padding = true, style, ...rest }: Props) {
  const styles = useThemedStyles((t) => ({
    card: {
      backgroundColor: elevated ? t.colors.surfaceElevated : t.colors.surface,
      borderRadius: t.radius.card,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: padding ? t.layout.cardPadding : 0,
      ...(elevated ? t.shadows.md : t.shadows.sm),
    },
  }));

  return (
    <View style={[styles.card, style]} {...rest}>
      {children}
    </View>
  );
}
