import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  ASSIGNMENT_LABEL,
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/src/lib/abacus/practice-utils';
import { colors, radius } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export type AbacusPortalRole = 'student' | 'teacher';
export type AbacusModeRoute = 'practice' | 'physical' | 'assessment' | 'tool';

const STUDENT_TABS: { id: AbacusModeRoute; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'practice', label: DIGITAL_PRACTICE_LABEL, icon: 'calculator-outline' },
  { id: 'physical', label: PHYSICAL_PRACTICE_LABEL, icon: 'hand-left-outline' },
  { id: 'assessment', label: ASSIGNMENT_LABEL, icon: 'clipboard-outline' },
];

const TEACHER_TABS: { id: AbacusModeRoute; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'tool', label: TEACHER_TOOL_LABEL, icon: 'construct-outline' },
  { id: 'practice', label: DIGITAL_PRACTICE_LABEL, icon: 'calculator-outline' },
  { id: 'physical', label: PHYSICAL_PRACTICE_LABEL, icon: 'hand-left-outline' },
];

function activeModeFromPath(pathname: string): AbacusModeRoute | null {
  if (pathname.includes('/teacher-tool') || pathname.includes('/tool')) return 'tool';
  if (pathname.includes('/physical')) return 'physical';
  if (pathname.includes('/assessment')) return 'assessment';
  if (pathname.includes('/digital')) return 'practice';
  if (pathname.includes('/practice') && !/\/practice\/?$/.test(pathname)) return 'practice';
  return null;
}

function modeHref(base: string, tabId: AbacusModeRoute): string {
  const nestedPractice = /\/(student|teacher)\/abacus\/practice$/.test(base);
  if (nestedPractice) {
    if (tabId === 'practice') return `${base}/digital`;
    if (tabId === 'physical') return `${base}/physical`;
    if (tabId === 'assessment') return `${base}/assessment`;
    if (tabId === 'tool') return `${base}/teacher-tool`;
  }
  return `${base}/${tabId}`;
}

export function AbacusModeTopNav({
  role,
  routeBase,
}: {
  role: AbacusPortalRole;
  routeBase?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { colors: c } = useAppAppearance();
  const active = activeModeFromPath(pathname);
  const tabs = role === 'student' ? STUDENT_TABS : TEACHER_TABS;
  const base = routeBase ?? `/abacus/${role}`;

  return (
    <View style={[styles.wrap, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.row}>
        {tabs.map((tab) => {
          const on = active === tab.id;
          return (
            <Pressable
              key={tab.id}
              style={[styles.tab, on ? styles.tabOn : null]}
              onPress={() => {
                if (!on) router.replace(modeHref(base, tab.id) as '/');
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Ionicons
                name={tab.icon}
                size={17}
                color={on ? '#FFFFFF' : c.textMuted}
                style={styles.icon}
              />
              <Text
                style={[styles.tabText, { color: on ? '#FFFFFF' : c.textMuted }]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 0,
    marginBottom: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    gap: 6,
    padding: 6,
  },
  tab: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    gap: 4,
    minHeight: 76,
  },
  tabOn: {
    backgroundColor: colors.emerald,
  },
  icon: {
    flexShrink: 0,
  },
  tabText: {
    width: '100%',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 13,
  },
});
