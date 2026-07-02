import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  portalRole: AbacusPortalRole;
};

/** About Abacus entry shown in LMS Classes / Learn when Abacus is embedded in Viswam. */
export function LmsAbacusAboutCard({ portalRole }: Props) {
  const router = useRouter();

  return (
    <Pressable
      style={styles.card}
      onPress={() =>
        router.push(`/${portalRole === 'teacher' ? 'teacher' : 'student'}/abacus/about` as Href)
      }
      accessibilityRole="button"
      accessibilityLabel="About Abacus"
    >
      <View style={styles.icon}>
        <Ionicons name="book-outline" size={22} color={colors.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>About Abacus</Text>
        <Text style={styles.sub}>Study guide for parts, finger technique, and soroban basics</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.navy },
  sub: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 },
});
