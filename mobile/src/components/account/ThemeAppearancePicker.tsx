import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThemePreference } from '@/src/design-system/theme/types';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

const OPTIONS: {
  value: ThemePreference;
  label: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'light', label: 'Light', hint: 'Bright & clear', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', hint: 'Easy on eyes', icon: 'moon-outline' },
  { value: 'system', label: 'System', hint: 'Match device', icon: 'phone-portrait-outline' },
];

export function ThemeAppearancePicker() {
  const { colors, preference, setPreference } = useAppAppearance();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.headerIcon, { backgroundColor: colors.accentMuted }]}>
          <Ionicons name="color-palette-outline" size={20} color={colors.accent} />
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text }]}>Appearance</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            Choose light, dark, or follow your device
          </Text>
        </View>
      </View>

      <View style={styles.optionsRow}>
        {OPTIONS.map((opt) => {
          const active = preference === opt.value;
          return (
            <Pressable
              key={opt.value}
              style={[
                styles.option,
                {
                  backgroundColor: active ? colors.chipActiveBg : colors.chipBg,
                  borderColor: active ? colors.chipActiveBorder : colors.border,
                },
              ]}
              onPress={() => setPreference(opt.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${opt.label} theme`}
            >
              <Ionicons
                name={opt.icon}
                size={22}
                color={active ? colors.chipActiveText : colors.textMuted}
              />
              <Text
                style={[
                  styles.optionLabel,
                  { color: active ? colors.chipActiveText : colors.text },
                ]}
              >
                {opt.label}
              </Text>
              <Text style={[styles.optionHint, { color: colors.textMuted }]}>{opt.hint}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 12, lineHeight: 17 },
  optionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  option: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 4,
  },
  optionLabel: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  optionHint: {
    fontSize: 10,
    textAlign: 'center',
  },
});
