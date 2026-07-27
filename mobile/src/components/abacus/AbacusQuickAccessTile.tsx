import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Props = {
  title: string;
  subtitle: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Flat row inside a shared box (matches My results list style). */
  embedded?: boolean;
  showDivider?: boolean;
};

export function AbacusQuickAccessTile({
  title,
  subtitle,
  onPress,
  icon,
  embedded = false,
  showDivider = false,
}: Props) {
  const { colors: c, isDark } = useAppAppearance();
  return (
    <Pressable
      style={({ pressed }) => [
        embedded ? styles.row : styles.tile,
        embedded
          ? { backgroundColor: c.surface }
          : { backgroundColor: c.surface, borderColor: c.border },
        showDivider && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: c.border,
        },
        pressed && { opacity: 0.92, backgroundColor: c.surfaceElevated },
      ]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {icon ? (
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: isDark ? c.accentMuted : '#fef3c7' },
          ]}
        >
          <Ionicons name={icon} size={20} color={isDark ? c.accent : '#b45309'} />
        </View>
      ) : null}
      <View style={styles.textWrap}>
        <Text style={[styles.tileTitle, { color: c.text }]}>{title}</Text>
        <Text style={[styles.tileSub, { color: c.textMuted }]}>{subtitle}</Text>
      </View>
      <View style={[styles.chevron, { backgroundColor: c.accentMuted }]}>
        <Ionicons name="chevron-forward" size={18} color={c.accent} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  row: {
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textWrap: { flex: 1, minWidth: 0 },
  tileTitle: { fontWeight: '700', fontSize: 16 },
  tileSub: { fontSize: 13, marginTop: 4 },
  chevron: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
