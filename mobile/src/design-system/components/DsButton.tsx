import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type Size = 'sm' | 'md' | 'lg';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  fullWidth?: boolean;
};

export function DsButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  fullWidth,
}: Props) {
  const styles = useThemedStyles((t) => {
    const padV = size === 'sm' ? 10 : size === 'lg' ? 16 : 14;
    const padH = size === 'lg' ? 24 : 20;
    const base = {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      gap: 8,
      paddingVertical: padV,
      paddingHorizontal: padH,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      alignSelf: fullWidth ? ('stretch' as const) : undefined,
    };
    const variants: Record<Variant, object> = {
      primary: { backgroundColor: t.colors.primary, borderColor: t.colors.primary },
      secondary: { backgroundColor: t.colors.surface, borderColor: t.colors.border },
      ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
      danger: { backgroundColor: t.colors.danger, borderColor: t.colors.danger },
      success: { backgroundColor: t.colors.success, borderColor: t.colors.success },
    };
    return StyleSheet.create({
      btn: { ...base, ...variants[variant], opacity: disabled ? 0.5 : 1 },
      labelPrimary: { color: t.colors.primaryForeground },
      labelSecondary: { color: t.colors.text },
      labelGhost: { color: t.colors.primary },
    });
  });

  const labelStyle =
    variant === 'primary' || variant === 'danger' || variant === 'success'
      ? styles.labelPrimary
      : variant === 'ghost'
        ? styles.labelGhost
        : styles.labelSecondary;

  const iconColor =
    variant === 'secondary' || variant === 'ghost'
      ? styles.labelGhost.color
      : styles.labelPrimary.color;

  return (
    <DsPressable
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || loading}
      style={styles.btn}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {icon ? <Ionicons name={icon} size={18} color={iconColor} /> : null}
          <DsText variant="bodyMedium" style={[labelStyle, { fontWeight: '600' }]}>
            {label}
          </DsText>
        </View>
      )}
    </DsPressable>
  );
}
