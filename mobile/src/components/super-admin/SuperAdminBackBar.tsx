import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type Props = {
  onPress: () => void;
  label?: string;
};

/** Native back control — pinned inside the top safe area (Android edge-to-edge). */
export function SuperAdminBackBar({ onPress, label = 'Back' }: Props) {
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.wrap}>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    backgroundColor: Colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    zIndex: 30,
    elevation: 8,
  },
  wrap: {
    paddingHorizontal: layout.screenPadding,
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
