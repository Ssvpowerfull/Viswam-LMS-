import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import { SuperAdminPageShell } from '@/src/components/super-admin/SuperAdminPageShell';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';

type HubAction = {
  id: string;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  moduleId: string;
  accent?: 'ott' | 'default';
};

const PATH_ACTIONS: HubAction[] = [
  {
    id: 'content-studio',
    title: 'Content studio',
    description: 'Add learning path videos, PDFs, and curriculum by product & class',
    icon: 'library-outline',
    moduleId: 'subjects-and-content',
  },
  {
    id: 'ott-studio',
    title: 'Viswam OTT studio',
    description: 'Upload OTT videos and manage the streaming catalog',
    icon: 'play-circle-outline',
    moduleId: 'viswam-ott-studio',
    accent: 'ott',
  },
  {
    id: 'periods',
    title: 'Learning periods',
    description: 'Build period timetables and assign path content',
    icon: 'time-outline',
    moduleId: 'periods',
  },
  {
    id: 'products',
    title: 'Products',
    description: 'Set up product lines, classes, and subjects first',
    icon: 'layers-outline',
    moduleId: 'products',
  },
];

export function SuperAdminPathsHub() {
  const router = useRouter();
  const { theme } = useTheme();

  return (
    <SuperAdminPageShell
      title="Paths & content"
      subtitle="Add, upload, and organize the learning catalog"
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
            <Ionicons name="map-outline" size={26} color={Colors.accent} />
          </View>
          <View style={styles.heroText}>
            <DsText variant="h2" style={styles.heroTitle}>
              Manage learning paths
            </DsText>
            <DsText variant="caption" style={styles.heroSub}>
              Upload in Content studio · OTT in OTT studio · Schools browse in their My Classes tab
            </DsText>
          </View>
        </View>
      </LinearGradient>

      <View style={[styles.infoCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
        <Ionicons name="information-circle-outline" size={20} color={Colors.success} />
        <DsText variant="caption" style={styles.infoText}>
          To add path items: open Content studio → pick a product → Learning path tab → upload or add
          YouTube. OTT videos are added separately in OTT studio.
        </DsText>
      </View>

      <View style={styles.sectionHeader}>
        <DsText variant="h3">Where to add content</DsText>
      </View>

      <View style={styles.actionList}>
        {PATH_ACTIONS.map((action) => {
          const ott = action.accent === 'ott';
          return (
            <Pressable
              key={action.id}
              style={[
                styles.actionRow,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: ott ? 'rgba(245,158,11,0.35)' : theme.colors.border,
                },
              ]}
              onPress={() => openSuperAdminNativeModule(router, action.moduleId)}
            >
              <View
                style={[
                  styles.actionIcon,
                  { backgroundColor: ott ? 'rgba(245,158,11,0.14)' : theme.colors.successMuted },
                ]}
              >
                <Ionicons
                  name={action.icon}
                  size={22}
                  color={ott ? Colors.accent : Colors.success}
                />
              </View>
              <View style={styles.actionBody}>
                <DsText variant="label" style={styles.actionTitle}>
                  {action.title}
                </DsText>
                <DsText variant="caption" style={styles.actionSub}>
                  {action.description}
                </DsText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={Colors.muted} />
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
            OTT access, calendar, analytics, and more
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
    marginBottom: spacing['3'],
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
  heroSub: { color: 'rgba(255,255,255,0.75)', marginTop: 4, lineHeight: 18 },
  infoCard: {
    flexDirection: 'row',
    gap: 10,
    marginHorizontal: layout.screenPadding,
    marginBottom: spacing['2'],
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  infoText: { flex: 1, lineHeight: 18, color: Colors.muted },
  sectionHeader: {
    paddingHorizontal: layout.screenPadding,
    marginTop: spacing['3'],
    marginBottom: spacing['3'],
  },
  actionList: {
    paddingHorizontal: layout.screenPadding,
    gap: 10,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBody: { flex: 1, gap: 4 },
  actionTitle: { fontWeight: '800' },
  actionSub: { color: Colors.muted, lineHeight: 17 },
  allModules: {
    marginHorizontal: layout.screenPadding,
    marginTop: spacing['6'],
    marginBottom: spacing['4'],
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
