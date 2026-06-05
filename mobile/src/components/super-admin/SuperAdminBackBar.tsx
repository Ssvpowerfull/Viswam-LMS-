import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  onPress: () => void;
  label?: string;
};

/** Native back control — stays inside the safe area on Android edge-to-edge. */
export function SuperAdminBackBar({ onPress, label = 'Back' }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, spacing['2']),
          paddingLeft: layout.screenPadding,
          paddingRight: layout.screenPadding,
        },
      ]}
    >
      <Pressable
        onPress={onPress}
        style={styles.btn}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="arrow-back" size={22} color={Colors.primary} />
        {label ? <Text style={styles.label}>{label}</Text> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: Colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    zIndex: 30,
    elevation: 8,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: spacing['2'],
  },
  label: {
    color: Colors.primary,
    fontWeight: '700',
    fontSize: 15,
  },
});
