import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  SUPER_ADMIN_MODULE_GROUPS,
  modulesByGroup,
  superAdminWebModuleIdFromRoute,
  type SuperAdminModule,
  type SuperAdminModuleGroup,
} from '@/src/lib/super-admin-modules';
import { DsInput, DsText, useTheme } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';
import { openSuperAdminNativeModule } from '@/src/lib/super-admin-navigation';
import { superAdminCanAccessModule } from '@/src/lib/super-admin-access';
import { useAuth } from '@/src/lib/auth';

type Props = {
  hideDashboard?: boolean;
};

const GROUP_ACCENTS: Record<
  SuperAdminModuleGroup,
  { icon: keyof typeof Ionicons.glyphMap; tint: string; bg: string }
> = {
  core: { icon: 'compass-outline', tint: Colors.primary, bg: 'rgba(26,53,87,0.08)' },
  content: { icon: 'library-outline', tint: Colors.success, bg: Colors.successBg },
  insights: { icon: 'analytics-outline', tint: '#254A73', bg: 'rgba(26,53,87,0.06)' },
  system: { icon: 'settings-outline', tint: Colors.textSecondary, bg: Colors.surfaceSubtle },
};

function isOttModule(id: string) {
  return id.includes('ott');
}

export function SuperAdminModuleGrid({ hideDashboard }: Props) {
  const router = useRouter();
  const { theme } = useTheme();
  const { user } = useAuth();
  const [query, setQuery] = useState('');

  const open = (mod: SuperAdminModule) => {
    const viewId = superAdminWebModuleIdFromRoute(mod.route) ?? mod.id;
    openSuperAdminNativeModule(router, viewId);
  };

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SUPER_ADMIN_MODULE_GROUPS.map((group) => {
      let items = modulesByGroup(group.key);
      if (hideDashboard) {
        items = items.filter((m) => m.id !== 'dashboard');
      }
      items = items.filter((m) => superAdminCanAccessModule(user, m.id));
      if (q) {
        items = items.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q),
        );
      }
      return { ...group, items };
    }).filter((g) => g.items.length > 0);
  }, [hideDashboard, query, user]);

  const totalCount = filteredGroups.reduce((n, g) => n + g.items.length, 0);

  return (
    <View style={styles.wrap}>
      <View style={styles.searchWrap}>
        <DsInput
          label="Search modules"
          value={query}
          onChangeText={setQuery}
          placeholder="OTT, schools, periods, analytics…"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <DsText variant="caption" color="muted" style={styles.count}>
          {totalCount} module{totalCount === 1 ? '' : 's'}
        </DsText>
      </View>

      {filteredGroups.length === 0 ? (
        <View style={[styles.empty, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Ionicons name="search-outline" size={32} color={theme.colors.textMuted} />
          <DsText variant="body" color="muted" style={{ marginTop: 12, textAlign: 'center' }}>
            No modules match “{query}”
          </DsText>
        </View>
      ) : null}

      {filteredGroups.map((group) => {
        const accent = GROUP_ACCENTS[group.key];
        return (
          <View
            key={group.key}
            style={[
              styles.section,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <View style={styles.sectionHead}>
              <View style={[styles.sectionIcon, { backgroundColor: accent.bg }]}>
                <Ionicons name={accent.icon} size={18} color={accent.tint} />
              </View>
              <View style={styles.sectionTitles}>
                <DsText variant="h3">{group.label}</DsText>
                <DsText variant="caption" color="muted">
                  {group.items.length} tool{group.items.length === 1 ? '' : 's'}
                </DsText>
              </View>
            </View>

            <View style={styles.sectionBody}>
              {group.items.map((mod, index) => {
                const ott = isOttModule(mod.id);
                const isLast = index === group.items.length - 1;
                return (
                  <Pressable
                    key={mod.id}
                    style={({ pressed }) => [
                      styles.row,
                      !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.border },
                      pressed && styles.rowPressed,
                    ]}
                    onPress={() => open(mod)}
                  >
                    <View
                      style={[
                        styles.rowIcon,
                        {
                          backgroundColor: ott ? 'rgba(245,158,11,0.14)' : accent.bg,
                          borderColor: ott ? 'rgba(245,158,11,0.35)' : 'transparent',
                          borderWidth: ott ? 1 : 0,
                        },
                      ]}
                    >
                      <Ionicons
                        name={mod.icon as keyof typeof Ionicons.glyphMap}
                        size={20}
                        color={ott ? Colors.accent : accent.tint}
                      />
                    </View>
                    <View style={styles.rowText}>
                      <DsText variant="label" style={styles.rowTitle}>
                        {mod.label}
                      </DsText>
                      <DsText variant="caption" color="muted" numberOfLines={2}>
                        {mod.description}
                      </DsText>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: layout.screenPadding,
    gap: spacing['4'],
  },
  searchWrap: {
    marginBottom: spacing['2'],
  },
  count: {
    marginTop: spacing['2'],
    marginLeft: 2,
  },
  empty: {
    alignItems: 'center',
    padding: spacing['8'],
    borderRadius: 20,
    borderWidth: 1,
  },
  section: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['4'],
  },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitles: { flex: 1 },
  sectionBody: {
    paddingBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: spacing['4'],
    paddingVertical: 14,
    minHeight: layout.minTouchTarget,
  },
  rowPressed: {
    opacity: 0.88,
    backgroundColor: 'rgba(0,168,107,0.04)',
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    fontWeight: '700',
  },
});
