import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  SUPER_ADMIN_MODULES,
  superAdminWebModuleIdFromRoute,
  type SuperAdminModule,
} from '@/src/lib/super-admin-modules';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import { SuperAdminPageShell } from './SuperAdminPageShell';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';

const QUICK_MODULES = SUPER_ADMIN_MODULES.filter((m) =>
  ['ai-content-studio', 'admins', 'subjects-and-content', 'home-banners', 'viswam-ott-studio', 'analytics'].includes(m.id),
);

export function SuperAdminHomeHub() {
  const router = useRouter();
  const { theme } = useTheme();

  const openModule = (mod: SuperAdminModule) => {
    const viewId = superAdminWebModuleIdFromRoute(mod.route);
    if (!viewId) return;
    openSuperAdminNativeModule(router, viewId);
  };

  return (
    <SuperAdminPageShell
      title="Dashboard"
      subtitle="Platform overview and shortcuts"
      badge="Super Admin"
      logoSize="xl"
    >
      <LinearGradient
        colors={[Colors.primary, '#254A73', '#2E5A85']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroRow}>
          <View style={styles.heroIcon}>
            <Ionicons name="shield-checkmark" size={28} color={Colors.accent} />
          </View>
          <View style={styles.heroText}>
            <DsText variant="h2" style={styles.heroTitle}>
              Command center
            </DsText>
            <DsText variant="caption" style={styles.heroSub}>
              AI Studio · Schools · Content · OTT · Analytics
            </DsText>
          </View>
        </View>
      </LinearGradient>

      <Pressable
        style={styles.aiFeatured}
        onPress={() => openSuperAdminNativeModule(router, 'ai-content-studio')}
      >
        <LinearGradient
          colors={['#5b21b6', '#7c3aed', '#4f46e5']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.aiFeaturedGradient}
        >
          <View style={styles.aiFeaturedIcon}>
            <Ionicons name="sparkles" size={26} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <DsText variant="label" style={styles.aiFeaturedTitle}>
              AI Content Studio
            </DsText>
            <DsText variant="caption" style={styles.aiFeaturedSub}>
              Generate premium learning content from textbooks
            </DsText>
          </View>
          <Ionicons name="chevron-forward" size={22} color="rgba(255,255,255,0.9)" />
        </LinearGradient>
      </Pressable>

      <View style={styles.sectionHeader}>
        <DsText variant="h3">Quick actions</DsText>
        <Pressable onPress={() => router.push('/super-admin/modules')} hitSlop={8}>
          <DsText variant="caption" color="primary" style={styles.seeAll}>
            See all
          </DsText>
        </Pressable>
      </View>

      <View style={styles.quickGrid}>
        {QUICK_MODULES.map((mod) => {
          const ott = mod.id.includes('ott');
          const ai = mod.id === 'ai-content-studio';
          return (
            <Pressable
              key={mod.id}
              style={[
                styles.quickTile,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: ai
                    ? 'rgba(124,58,237,0.35)'
                    : ott
                      ? 'rgba(245,158,11,0.35)'
                      : theme.colors.border,
                },
              ]}
              onPress={() => openModule(mod)}
            >
              <View
                style={[
                  styles.quickIcon,
                  {
                    backgroundColor: ai
                      ? 'rgba(124,58,237,0.14)'
                      : ott
                        ? 'rgba(245,158,11,0.14)'
                        : theme.colors.successMuted,
                  },
                ]}
              >
                <Ionicons
                  name={mod.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={ai ? '#7c3aed' : ott ? Colors.accent : Colors.success}
                />
              </View>
              <DsText variant="label" numberOfLines={2} style={styles.quickLabel}>
                {mod.label}
              </DsText>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        style={styles.allModules}
        onPress={() => router.push('/super-admin/modules')}
      >
        <View>
          <DsText variant="label" style={styles.allModulesTitle}>
            All modules
          </DsText>
          <DsText variant="caption" style={styles.allModulesSub}>
            {SUPER_ADMIN_MODULES.length} tools · organized by category
          </DsText>
        </View>
        <View style={styles.allModulesArrow}>
          <Ionicons name="arrow-forward" size={20} color="#fff" />
        </View>
      </Pressable>
    </SuperAdminPageShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginHorizontal: layout.screenPadding,
    borderRadius: 20,
    padding: spacing['5'],
    marginBottom: spacing['2'],
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: { flex: 1 },
  heroTitle: { color: '#FFFFFF', fontWeight: '800' },
  heroSub: { color: 'rgba(255,255,255,0.75)', marginTop: 4 },
  aiFeatured: {
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['2'],
    borderRadius: 20,
    overflow: 'hidden',
  },
  aiFeaturedGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  aiFeaturedIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiFeaturedTitle: { color: '#fff', fontWeight: '800', fontSize: 16 },
  aiFeaturedSub: { color: 'rgba(255,255,255,0.85)', marginTop: 4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    marginTop: spacing['4'],
    marginBottom: spacing['3'],
  },
  seeAll: { fontWeight: '700' },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: layout.screenPadding - 4,
    gap: 10,
  },
  quickTile: {
    width: '47.5%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    minHeight: 108,
  },
  quickIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  quickLabel: { fontWeight: '700', lineHeight: 18 },
  allModules: {
    marginHorizontal: layout.screenPadding,
    marginTop: spacing['6'],
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.primary,
  },
  allModulesTitle: { color: '#fff', fontWeight: '800', fontSize: 16 },
  allModulesSub: { color: 'rgba(255,255,255,0.85)', marginTop: 4 },
  allModulesArrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
