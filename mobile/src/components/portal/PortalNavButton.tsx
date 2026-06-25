import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

type Portal = 'abacus' | 'viswam';

type Props = {
  portal: Portal;
  onPress: () => void;
};

const CONFIG = {
  abacus: {
    label: 'Abacus',
    icon: 'calculator-outline' as const,
    colors: ['#f59e0b', '#d97706', '#b45309'] as [string, string, ...string[]],
    borderColor: 'rgba(245, 158, 11, 0.45)',
    textColor: '#92400e',
  },
  viswam: {
    label: 'Viswam LMS',
    icon: 'school-outline' as const,
    colors: ['#10b981', '#059669', '#047857'] as [string, string, ...string[]],
    borderColor: 'rgba(16, 185, 129, 0.45)',
    textColor: '#065f46',
  },
};

export function PortalNavButton({ portal, onPress }: Props) {
  const cfg = CONFIG[portal];

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.wrap, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Open ${cfg.label}`}
      hitSlop={6}
    >
      <View style={[styles.pill, { borderColor: cfg.borderColor }]}>
        <LinearGradient colors={cfg.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconWrap}>
          <Ionicons name={cfg.icon} size={18} color="#fff" />
        </LinearGradient>
        <Text style={[styles.label, { color: cfg.textColor }]}>{cfg.label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    paddingRight: 14,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: '#fff',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
