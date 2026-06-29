import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title: string;
  subtitle: string;
  onPress: () => void;
};

export function AbacusQuickAccessTile({ title, subtitle, onPress }: Props) {
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.textWrap}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.tileSub}>{subtitle}</Text>
      </View>
      <View style={styles.chevron}>
        <Ionicons name="chevron-forward" size={18} color={colors.navy} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tilePressed: {
    opacity: 0.92,
    backgroundColor: colors.surfaceLight,
  },
  textWrap: { flex: 1, minWidth: 0 },
  tileTitle: { fontWeight: '700', color: colors.text, fontSize: 16 },
  tileSub: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  chevron: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
