import { useMemo, useContext, memo, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { TouchableOpacity } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BottomTabBarHeightCallbackContext } from '@react-navigation/bottom-tabs';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '@/src/lib/auth';
import {
  abacusHomePath,
  hasAbacusAccess,
  hasViswamAccess,
  viswamHomePath,
} from '@/src/lib/product-access';
import { useTheme } from '@/src/design-system';
import { useMobilePending } from '@/src/components/ui/MobilePendingOverlay';

export const CUSTOM_TAB_BAR_NAV_HEIGHT = 64;
const CENTER_BTN = 48;

const GOLD = '#F5C96A';
const GOLD_ICON = '#7A5300';
const INACTIVE = '#AAAAAA';
const ACTIVE_ICON = '#F5C96A';
const ACTIVE_LABEL = '#A07000';

export type CustomTabBarCenter = 'abacus' | 'viswam' | 'none';

export type CustomTabBarProps = BottomTabBarProps & {
  center?: CustomTabBarCenter;
};

function bottomPadFor(inset: number): number {
  return Math.max(inset, Platform.OS === 'ios' ? 8 : 6);
}

/** Height of the navbar strip (safe area + tab row). */
export function customTabBarBarHeight(bottomInset: number): number {
  return CUSTOM_TAB_BAR_NAV_HEIGHT + bottomPadFor(bottomInset);
}

/** Content inset — same as bar height (no floating overflow). */
export function customTabBarTotalHeight(bottomInset: number): number {
  return customTabBarBarHeight(bottomInset);
}

function isVisibleTab(options: BottomTabBarProps['descriptors'][string]['options']): boolean {
  if ((options as { href?: string | null }).href === null) return false;
  if (options.tabBarButton === null) return false;
  return Boolean(options.tabBarIcon);
}

type TabSlotProps = {
  label: string;
  focused: boolean;
  onPress: () => void;
  icon: React.ReactNode;
  compact?: boolean;
  loading?: boolean;
};

function TabSlot({ label, focused, onPress, icon, compact, loading }: TabSlotProps) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.65}
      style={[styles.tabSlot, compact && styles.tabSlotCompact, loading && styles.tabSlotLoading]}
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={label}
    >
      {loading ? (
        <ActivityIndicator size="small" color={ACTIVE_ICON} style={styles.tabLoader} />
      ) : (
        icon
      )}
      <Text
        style={[
          styles.tabLabel,
          compact && styles.tabLabelCompact,
          focused ? styles.tabLabelActive : styles.tabLabelInactive,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const MemoTabSlot = memo(TabSlot);

/**
 * Flat bottom tab bar with a golden center portal button (inline, no curve or float).
 * - LMS portals: center opens Abacus
 * - Abacus portals: center returns to Viswam LMS (when available)
 */
export function CustomTabBar({
  state,
  descriptors,
  navigation,
  center = 'abacus',
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const router = useRouter();
  const { user } = useAuth();
  const { theme } = useTheme();
  const { runPending } = useMobilePending();
  const [pendingRouteKey, setPendingRouteKey] = useState<string | null>(null);

  const bottomPad = bottomPadFor(insets.bottom);
  const barHeight = customTabBarBarHeight(insets.bottom);
  const bgColor = theme.colors.tabBar;

  const showCenter =
    (center === 'abacus' && hasAbacusAccess(user)) ||
    (center === 'viswam' && hasViswamAccess(user));

  const visibleRoutes = useMemo(
    () => state.routes.filter((route) => isVisibleTab(descriptors[route.key].options)),
    [state.routes, descriptors],
  );

  const compact = visibleRoutes.length >= 5;

  const splitAt = Math.ceil(visibleRoutes.length / 2);
  const leftRoutes = visibleRoutes.slice(0, splitAt);
  const rightRoutes = visibleRoutes.slice(splitAt);

  const onCenterPress = useCallback(() => {
    runPending(async () => {
      if (center === 'viswam') {
        router.push(viswamHomePath(user?.role) as Href);
        return;
      }
      router.push(abacusHomePath(user?.role, user) as Href);
    });
  }, [center, router, runPending, user]);

  const centerIcon = center === 'viswam' ? 'school' : 'calculator';
  const centerTitle = center === 'viswam' ? 'LMS' : 'Abacus';
  const centerLabel =
    center === 'viswam' ? 'Open Viswam LMS portal' : 'Open Abacus portal';

  const renderRoute = useCallback(
    (route: (typeof visibleRoutes)[number]) => {
      const { options } = descriptors[route.key];
      const index = state.routes.indexOf(route);
      const isFocused = state.index === index;
      const label =
        options.tabBarLabel !== undefined
          ? String(options.tabBarLabel)
          : options.title !== undefined
            ? String(options.title)
            : route.name;

      const onPress = () => {
        if (isFocused) return;
        setPendingRouteKey(route.key);
        runPending(async () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (event.defaultPrevented) return;
          navigation.navigate(route.name, route.params);
        }).finally(() => {
          setPendingRouteKey((key) => (key === route.key ? null : key));
        });
      };

      const color = isFocused ? ACTIVE_ICON : INACTIVE;

      return (
        <MemoTabSlot
          key={route.key}
          label={label}
          focused={isFocused}
          onPress={onPress}
          compact={compact}
          loading={pendingRouteKey === route.key}
          icon={options.tabBarIcon?.({ focused: isFocused, color, size: compact ? 20 : 22 })}
        />
      );
    },
    [compact, descriptors, navigation, pendingRouteKey, runPending, state.index, state.routes, visibleRoutes],
  );

  return (
    <View
      style={[styles.root, { height: barHeight, backgroundColor: bgColor }]}
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
    >
      <View style={[styles.tabsRow, { paddingBottom: bottomPad }]}>
        <View style={styles.sideTabs}>{leftRoutes.map(renderRoute)}</View>

        {showCenter ? (
          <TouchableOpacity
            onPress={onCenterPress}
            activeOpacity={0.75}
            style={styles.centerSlot}
            accessibilityRole="button"
            accessibilityLabel={centerLabel}
          >
            <View style={styles.centerBtn}>
              <Ionicons name={centerIcon} size={24} color={GOLD_ICON} />
            </View>
            <Text style={styles.centerLabel}>{centerTitle}</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.sideTabs}>{rightRoutes.map(renderRoute)}</View>
      </View>
    </View>
  );
}

export const MemoCustomTabBar = memo(CustomTabBar);

const styles = StyleSheet.create({
  root: {},
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  sideTabs: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
  },
  tabSlot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 4,
    minWidth: 52,
  },
  tabSlotCompact: {
    minWidth: 42,
    paddingVertical: 2,
    gap: 1,
  },
  tabSlotPressed: {
    opacity: 0.65,
  },
  tabSlotLoading: {
    opacity: 0.9,
  },
  tabLoader: {
    height: 22,
  },
  tabLabel: {
    fontSize: 10,
  },
  tabLabelCompact: {
    fontSize: 9,
  },
  tabLabelActive: {
    color: ACTIVE_LABEL,
    fontWeight: '600',
  },
  tabLabelInactive: {
    color: INACTIVE,
    fontWeight: '500',
  },
  centerSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    width: CENTER_BTN + 16,
    gap: 2,
  },
  centerSlotPressed: {
    opacity: 0.75,
  },
  centerBtn: {
    width: CENTER_BTN,
    height: CENTER_BTN,
    borderRadius: CENTER_BTN / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD,
  },
  centerLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: ACTIVE_LABEL,
  },
});
