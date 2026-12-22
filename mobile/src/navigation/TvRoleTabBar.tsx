import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TvFocusablePressable } from '@/src/components/tv/TvFocusablePressable';
import { useNavigation } from 'expo-router';
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { activateBottomTab, tabDescriptorNav } from '@/src/navigation/activate-tab';
import { Colors } from '@/constants/Colors';

const TV_FOCUS = '#34d399';

/** Matches CustomTabBar - hide Expo Router stack screens marked with href: null. */
function isVisibleTab(options: BottomTabBarProps['descriptors'][string]['options']): boolean {
  if ((options as { href?: string | null }).href === null) return false;
  if ((options as { hidden?: boolean }).hidden) return false;
  if (options.tabBarButton === null) return false;
  return Boolean(options.tabBarIcon);
}

/** Reserve space above the TV bottom tab bar so scroll content is not covered. */
export function tvTabBarBottomInset(_bottomInset = 0): number {
  return 72;
}

/**
 * Bottom tab bar for Android TV - shows a clear D-pad focus ring (not just the active route).
 */
export function TvRoleTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps & Pick<Parameters<typeof activateBottomTab>[0], 'emitter' | 'navigateToTab'>) {
  const navigation = useNavigation();
  const [focusIndex, setFocusIndex] = useState(state.index);

  const visibleRoutes = state.routes.filter((route) =>
    isVisibleTab(descriptors[route.key].options),
  );

  useEffect(() => {
    setFocusIndex(state.index);
  }, [state.index]);

  return (
    <View style={styles.wrap}>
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
          const iconColor = isSelected || isTvFocused ? '#FFFFFF' : Colors.muted;

          const onPress = () => {
            activateBottomTab({
              route,
              isFocused: isSelected,
              emitter,
              navigateToTab,
              navigation: tabDescriptorNav(descriptors, route.key) ?? navigation,
            });
          };

          return (
            <View key={route.key} style={styles.itemSlot}>
              <TvFocusablePressable
                focusable
                onFocus={() => setFocusIndex(index)}
                onBlur={() => setFocusIndex((prev) => (prev === index ? -1 : prev))}
                onPress={onPress}
                style={() => [
                  styles.item,
                  isSelected && styles.itemSelected,
                  isTvFocused && styles.itemFocused,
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
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 64,
    backgroundColor: '#0B1F3A',
    paddingVertical: 2,
    paddingHorizontal: 10,
    borderTopWidth: 2,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  bar: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 12,
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  itemSlot: {
    flex: 1,
  },
  item: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: 'transparent',
    height: 52,
    gap: 0,
  },
  itemSelected: {
    backgroundColor: 'transparent',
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
    fontSize: 10,
    fontWeight: '600',
    color: Colors.muted,
    textAlign: 'center',
    backgroundColor: 'transparent',
  },
  labelSelected: {
    color: '#FFFFFF',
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
