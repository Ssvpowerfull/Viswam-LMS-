import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Colors } from '@/constants/Colors';

const TV_FOCUS = '#34d399';

/** Matches CustomTabBar — hide Expo Router stack screens marked with href: null. */
function isVisibleTab(options: BottomTabBarProps['descriptors'][string]['options']): boolean {
  if ((options as { href?: string | null }).href === null) return false;
  if (options.tabBarButton === null) return false;
  return Boolean(options.tabBarIcon);
}

/** Reserve space above the TV bottom tab bar so scroll content is not covered. */
export function tvTabBarBottomInset(bottomInset = 0): number {
  const bottom = Math.max(bottomInset, Platform.OS === 'android' ? 12 : 8);
  // wrap paddingTop + bar padding + item minHeight + wrap paddingBottom + focus ring
  return 10 + 16 + 72 + bottom + 20;
}

/**
 * Bottom tab bar for Android TV — shows a clear D-pad focus ring (not just the active route).
 */
export function TvRoleTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, Platform.OS === 'android' ? 12 : 8);
  const [focusIndex, setFocusIndex] = useState(state.index);

  const visibleRoutes = state.routes.filter((route) =>
    isVisibleTab(descriptors[route.key].options),
  );

  useEffect(() => {
    setFocusIndex(state.index);
  }, [state.index]);

  return (
    <View style={[styles.wrap, { paddingBottom: bottom }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {visibleRoutes.map((route) => {
          const { options } = descriptors[route.key];
          const index = state.routes.indexOf(route);
          const label =
            options.tabBarLabel !== undefined
              ? String(options.tabBarLabel)
              : options.title !== undefined
                ? String(options.title)
                : route.name;

          const isSelected = state.index === index;
          const isTvFocused = focusIndex === index;
          const iconColor = isSelected ? Colors.primary : Colors.muted;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isSelected && !event.defaultPrevented) {
              navigation.navigate(route.name, route.params);
            }
          };

          return (
            <TvFocusablePressable
              key={route.key}
              focusable
              onFocus={() => setFocusIndex(index)}
              onBlur={() => setFocusIndex((prev) => (prev === index ? -1 : prev))}
              onPress={onPress}
              style={({ focused }) => [
                styles.item,
                isSelected && styles.itemSelected,
                (focused || isTvFocused) && styles.itemFocused,
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={label}
            >
              {options.tabBarIcon?.({
                focused: isSelected,
                color: iconColor,
                size: 26,
              })}
              <Text
                style={[
                  styles.label,
                  isSelected && styles.labelSelected,
                  (isTvFocused || isSelected) && styles.labelFocused,
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
              {isTvFocused ? <View style={styles.focusPip} /> : null}
            </TvFocusablePressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#0B1F3A',
    paddingTop: 10,
    paddingHorizontal: 16,
    borderTopWidth: 2,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  bar: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: 'transparent',
    minHeight: 72,
    gap: 4,
  },
  itemSelected: {
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
  },
  itemFocused: {
    borderColor: TV_FOCUS,
    backgroundColor: 'rgba(52, 211, 153, 0.22)',
    transform: [{ scale: 1.04 }],
    shadowColor: TV_FOCUS,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
    textAlign: 'center',
  },
  labelSelected: {
    color: Colors.primary,
    fontWeight: '700',
  },
  labelFocused: {
    color: '#ffffff',
  },
  focusPip: {
    position: 'absolute',
    top: 6,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: TV_FOCUS,
  },
});
