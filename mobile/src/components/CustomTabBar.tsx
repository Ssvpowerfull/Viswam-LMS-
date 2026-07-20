import { useMemo, useContext, memo, useCallback, useRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { BottomTabBarHeightCallbackContext } from '@react-navigation/bottom-tabs';
import { StackActions } from '@react-navigation/native';
import { useRouter, type Href } from 'expo-router';
import { emitTabReset } from '@/src/navigation/tab-reset';
import { useAuth } from '@/src/lib/auth';
import {
  abacusHomePath,
  hasAbacusAccess,
  hasViswamAccess,
  viswamHomePath,
} from '@/src/lib/product-access';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export const CUSTOM_TAB_BAR_NAV_HEIGHT = 62;
export const CUSTOM_TAB_BAR_FLOAT_GAP = 10;
export const CUSTOM_TAB_BAR_SIDE_INSET = 14;
const CENTER_BTN = 44;
const ACTIVE_CUBOID = 44;

const GOLD = '#F5C96A';
const GOLD_ICON = '#7A5300';

// Real blur only on iOS - Android blur/compositing is expensive and hurts
// touch latency, so it gets a near-opaque solid fill instead.
const USE_BLUR = Platform.OS === 'ios';

export type CustomTabBarCenter = 'abacus' | 'viswam' | 'none';

export type CustomTabBarProps = BottomTabBarProps & {
  center?: CustomTabBarCenter;
};

function bottomPadFor(inset: number): number {
  return Math.max(inset, Platform.OS === 'ios' ? 10 : 8);
}

/** Height reserved by the floating glass navbar (pill + float gap + safe area). */
export function customTabBarBarHeight(bottomInset: number): number {
  return CUSTOM_TAB_BAR_NAV_HEIGHT + CUSTOM_TAB_BAR_FLOAT_GAP + bottomPadFor(bottomInset);
}

/** Content inset so scroll content clears the floating pill. */
export function customTabBarTotalHeight(bottomInset: number): number {
  return customTabBarBarHeight(bottomInset) + 4;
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
  activeColor: string;
  inactiveColor: string;
  cuboidBg: string;
};

function TabSlot({
  label,
  focused,
  onPress,
  icon,
  compact,
  activeColor,
  inactiveColor,
  cuboidBg,
}: TabSlotProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.tabSlot,
        compact && styles.tabSlotCompact,
        pressed && styles.pressed,
      ]}
      android_disableSound
      hitSlop={4}
      accessibilityRole="button"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={label}
    >
      <View
        style={[
          styles.iconCuboid,
          focused && { backgroundColor: cuboidBg },
          compact && styles.iconCuboidCompact,
        ]}
      >
        {icon}
      </View>
      <Text
        style={[
          styles.tabLabel,
          compact && styles.tabLabelCompact,
          { color: focused ? activeColor : inactiveColor },
          focused && styles.tabLabelActive,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const MemoTabSlot = memo(TabSlot);

/**
 * Floating iOS-style glass pill tab bar with rounded cuboid active highlights.
 * Optional center portal button for Abacus / Viswam switching.
 */
export function CustomTabBar({
  state,
  descriptors,
  navigation,
  center = 'none',
}: CustomTabBarProps) {
  const insets = useSafeAreaInsets();
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const lastReportedHeightRef = useRef<number | null>(null);
  const router = useRouter();
  const { user } = useAuth();
  const { colors, isDark } = useAppAppearance();

  const bottomPad = bottomPadFor(insets.bottom);
  const barHeight = customTabBarBarHeight(insets.bottom);

  const showCenter =
    (center === 'abacus' && hasAbacusAccess(user)) ||
    (center === 'viswam' && hasViswamAccess(user));

  const visibleRoutes = useMemo(
    () => state.routes.filter((route) => isVisibleTab(descriptors[route.key].options)),
    [state.routes, descriptors],
  );

  const compact = visibleRoutes.length >= 5 || (showCenter && visibleRoutes.length >= 4);

  const splitAt = Math.ceil(visibleRoutes.length / 2);
  const leftRoutes = showCenter ? visibleRoutes.slice(0, splitAt) : visibleRoutes;
  const rightRoutes = showCenter ? visibleRoutes.slice(splitAt) : [];

  const activeColor = colors.accent;
  const inactiveColor = colors.textMuted;
  const cuboidBg = colors.accentMuted;

  const onCenterPress = useCallback(() => {
    if (center === 'viswam') {
      router.push(viswamHomePath(user?.role) as Href);
      return;
    }
    router.push(abacusHomePath(user?.role, user) as Href);
  }, [center, router, user]);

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
        const event = navigation.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
        if (event.defaultPrevented) return;

        if (!isFocused) {
          navigation.navigate(route.name, route.params);
        }

        // Always land on the tab's first page: pop any nested stack back to its
        // root and let screens with internal drill-down state reset themselves.
        const nested = route.state;
        if (
          nested?.key &&
          typeof nested.index === 'number' &&
          nested.index > 0
        ) {
          navigation.dispatch({ ...StackActions.popToTop(), target: nested.key });
        }
        emitTabReset(route.name);
      };

      const color = isFocused ? activeColor : inactiveColor;

      return (
        <MemoTabSlot
          key={route.key}
          label={label}
          focused={isFocused}
          onPress={onPress}
          compact={compact}
          activeColor={activeColor}
          inactiveColor={inactiveColor}
          cuboidBg={cuboidBg}
          icon={options.tabBarIcon?.({ focused: isFocused, color, size: compact ? 18 : 20 })}
        />
      );
    },
    [
      activeColor,
      compact,
      cuboidBg,
      descriptors,
      inactiveColor,
      navigation,
      state.index,
      state.routes,
      visibleRoutes,
    ],
  );

  const pillFillColor = isDark
    ? USE_BLUR
      ? 'rgba(37, 43, 58, 0.72)'
      : 'rgba(37, 43, 58, 0.97)'
    : USE_BLUR
      ? 'rgba(255, 255, 255, 0.78)'
      : 'rgba(255, 255, 255, 0.97)';

  const tabsContent = (
    <View style={[styles.pillFill, { backgroundColor: pillFillColor }]}>
      <View style={styles.tabsRow}>
        {showCenter ? (
          <>
            <View style={styles.sideTabs}>{leftRoutes.map(renderRoute)}</View>
            <Pressable
              onPress={onCenterPress}
              style={({ pressed }) => [styles.centerSlot, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={centerLabel}
            >
              <View style={styles.centerBtn}>
                <Ionicons name={centerIcon} size={22} color={GOLD_ICON} />
              </View>
              <Text style={[styles.centerLabel, { color: activeColor }]}>{centerTitle}</Text>
            </Pressable>
            <View style={styles.sideTabs}>{rightRoutes.map(renderRoute)}</View>
          </>
        ) : (
          <View style={styles.sideTabsFull}>{visibleRoutes.map(renderRoute)}</View>
        )}
      </View>
    </View>
  );

  return (
    <View
      style={[styles.root, { height: barHeight, paddingBottom: bottomPad }]}
      pointerEvents="box-none"
      onLayout={(e) => {
        const height = e.nativeEvent.layout.height;
        if (lastReportedHeightRef.current === height) return;
        lastReportedHeightRef.current = height;
        onHeightChange?.(height);
      }}
    >
      <View
        style={[
          styles.pillShadow,
          {
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(26, 53, 87, 0.1)',
            shadowColor: isDark ? '#000' : '#0B1F3A',
          },
        ]}
      >
        {USE_BLUR ? (
          <BlurView intensity={55} tint={isDark ? 'dark' : 'light'} style={styles.pillBlur}>
            {tabsContent}
          </BlurView>
        ) : (
          tabsContent
        )}
      </View>
    </View>
  );
}

export const MemoCustomTabBar = memo(CustomTabBar);

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: CUSTOM_TAB_BAR_SIDE_INSET,
    paddingTop: CUSTOM_TAB_BAR_FLOAT_GAP,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
  },
  pressed: {
    opacity: 0.7,
  },
  pillShadow: {
    height: CUSTOM_TAB_BAR_NAV_HEIGHT,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  pillBlur: {
    flex: 1,
  },
  pillFill: {
    flex: 1,
  },
  tabsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  sideTabs: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
  },
  sideTabsFull: {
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
    minWidth: 48,
    minHeight: 52,
  },
  tabSlotCompact: {
    minWidth: 40,
    paddingVertical: 2,
    gap: 1,
  },
  iconCuboid: {
    width: ACTIVE_CUBOID,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCuboidCompact: {
    width: 36,
    height: 28,
    borderRadius: 9,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  tabLabelCompact: {
    fontSize: 9,
  },
  tabLabelActive: {
    fontWeight: '700',
  },
  centerSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    width: CENTER_BTN + 14,
    gap: 2,
  },
  centerBtn: {
    width: CENTER_BTN,
    height: CENTER_BTN,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: GOLD,
    shadowColor: '#7A5300',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  centerLabel: {
    fontSize: 9,
    fontWeight: '700',
  },
});
