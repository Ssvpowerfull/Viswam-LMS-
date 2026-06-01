import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  SUPER_ADMIN_MODULE_GROUPS,
  modulesByGroup,
  type SuperAdminModule,
} from '@/src/lib/super-admin-modules';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  hideDashboard?: boolean;
};

export function SuperAdminModuleGrid({ hideDashboard }: Props) {
  const router = useRouter();

  const open = (mod: SuperAdminModule) => {
    router.push(mod.route as '/super-admin/ott');
  };

  return (
    <View style={styles.wrap}>
      {SUPER_ADMIN_MODULE_GROUPS.map((group) => {
        let items = modulesByGroup(group.key);
        if (hideDashboard) {
          items = items.filter((m) => m.id !== 'dashboard');
        }
        if (!items.length) return null;
        return (
          <View key={group.key} style={styles.group}>
            <Text style={styles.groupLabel}>{group.label}</Text>
            {items.map((mod) => (
              <Pressable
                key={mod.id}
                style={({ pressed }) => [styles.tile, pressed && styles.tilePressed]}
                onPress={() => open(mod)}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={mod.icon as keyof typeof Ionicons.glyphMap}
                    size={22}
                    color={colors.emerald}
                  />
                </View>
                <View style={styles.tileBody}>
                  <Text style={styles.tileTitle}>{mod.label}</Text>
                  <Text style={styles.tileSub} numberOfLines={2}>
                    {mod.description}
                  </Text>
                </View>
                <View style={styles.chevWrap}>
                  <Ionicons name="chevron-forward" size={18} color={colors.emerald} />
                </View>
              </Pressable>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: spacing.lg },
  group: { marginBottom: spacing.md },
  groupLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.textMuted,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.md,
    marginBottom: 8,
  },
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  tilePressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileBody: { flex: 1, minWidth: 0 },
  tileTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  tileSub: { fontSize: 12, color: colors.textMuted, marginTop: 3, lineHeight: 17 },
  chevWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surfaceMint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
